<?php

declare(strict_types=1);

namespace App\Library;

use ApiPlatform\Validator\Exception\ValidationException;
use App\Entity\Household;
use App\Entity\LibraryEntry;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\PackSubscription;
use App\Entity\Recipe;
use App\Entity\User;
use App\Enum\LibraryEntryState;
use App\Enum\LibraryOrigin;
use App\Enum\PackRecipeStatus;
use App\Repository\TasteProfileRepository;
use App\Shopping\IngredientCatalog;
use App\Taste\NotesQueue;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Recipe packs in households' libraries (docs/RECIPE-PACKS.md). A household that adds a pack gets
 * an entry (LibraryEntry, origin pack) for each of its published recipes; publishing the pack
 * again adds the new ones to every household that has it and takes the retired ones away.
 *
 * A pack recipe leaving a library (retired, hidden, its pack left) also leaves that household's
 * menus from today on: the meal is emptied, so the shopping list follows. Past weeks keep it.
 *
 * When a household has its own recipe from the same link, the pack's copy is "shadowed": its own
 * shows, the pack's doesn't, until its own is gone.
 */
final readonly class Packs
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private IngredientCatalog $catalog,
        private TasteProfileRepository $profiles,
        private NotesQueue $notes,
        private RecipeFields $fields,
        private RecipeChanges $changes,
    ) {
    }

    /**
     * Whether the app offers packs to start with: once, to a household with an empty library that
     * has added none (right after the first sign-in).
     */
    public function shouldOffer(Household $household): bool
    {
        if ($household->wasOfferedPacks()) {
            return false;
        }

        return 0 === self::int($this->entityManager->getConnection()->fetchOne(
            'SELECT (SELECT count(*) FROM library_entry WHERE household_id = :h) + (SELECT count(*) FROM pack_subscription WHERE household_id = :h)',
            ['h' => $household->getId()->toRfc4122()],
        ));
    }

    public function subscription(Household $household, Pack $pack): ?PackSubscription
    {
        return $this->entityManager->getRepository(PackSubscription::class)->findOneBy(['household' => $household, 'pack' => $pack]);
    }

    /** @return list<PackSubscription> */
    public function subscriptions(Household $household): array
    {
        /* @var list<PackSubscription> */
        return $this->entityManager->getRepository(PackSubscription::class)->findBy(['household' => $household]);
    }

    /** Adds the pack's published recipes to the household's library. */
    public function subscribe(Household $household, Pack $pack, ?User $by): PackSubscription
    {
        if (!$pack->isPublished()) {
            throw new \LogicException('Only a published pack can be added.');
        }
        $household->markOfferedPacks();
        $subscription = $this->subscription($household, $pack);
        if (null !== $subscription) {
            $this->entityManager->flush();

            return $subscription;
        }
        $subscription = new PackSubscription($household, $pack, $by);
        $this->entityManager->persist($subscription);
        $this->entityManager->flush();

        $recipes = $this->recipesOf($pack->publishedRecipes());
        $this->addEntries($pack, $recipes, $household);
        $this->arrived([$household], $recipes);

        return $subscription;
    }

    /** Takes the pack's recipes out of the household's library and menus (from today on). */
    public function leave(Household $household, Pack $pack): void
    {
        $subscription = $this->subscription($household, $pack);
        if (null === $subscription) {
            return;
        }
        $this->clearUpcomingMeals([$household->getId()->toRfc4122()], $this->recipeIds($pack));
        $this->entityManager->remove($subscription);
        $this->entityManager->flush();
        // The entries go with the subscription (ON DELETE CASCADE): forget the loaded ones.
        $this->forgetEntries();
    }

    /** A pack recipe the household doesn't want: out of its library and menus, and later syncs leave it out. */
    public function hide(Household $household, Recipe $recipe): void
    {
        $entry = $this->packEntry($household, $recipe);
        $entry->setState(LibraryEntryState::Hidden);
        $this->entityManager->flush();
        $this->clearUpcomingMeals([$household->getId()->toRfc4122()], [$recipe->getId()->toRfc4122()]);
    }

    /** Back in the library (unless the household has its own copy of it). */
    public function show(Household $household, Recipe $recipe): void
    {
        $entry = $this->packEntry($household, $recipe);
        $entry->setState(LibraryEntryState::Visible);
        $this->entityManager->flush();
        $this->refreshShadows([$household->getId()->toRfc4122()]);
        $this->entityManager->refresh($entry);
    }

    /**
     * Publishes the pack, with what is waiting: recipes ready go to every household that has it,
     * fixes to published ones reach them, those marked to retire leave them (and their menus,
     * from today on).
     *
     * @return array{added: int, corrected: int, retired: int}
     *
     * @throws ValidationException when a recipe's fixes no longer make a valid recipe (nothing is published)
     */
    public function publish(Pack $pack): array
    {
        $added = [];
        $retired = [];
        $corrected = [];
        // Fixes first: if one doesn't make a valid recipe, nothing has changed yet.
        foreach ($pack->getRecipes() as $packRecipe) {
            $recipe = $packRecipe->recipe();
            if ('corrected' === $packRecipe->state() && null !== $recipe) {
                $this->fields->apply($recipe, $packRecipe->getCorrections() ?? []);
                $packRecipe->discardCorrections();
                $corrected[] = $recipe;
            }
        }
        foreach ($pack->getRecipes() as $packRecipe) {
            if (PackRecipeStatus::Ready === $packRecipe->getStatus() && null !== $packRecipe->recipe()) {
                $packRecipe->markPublished();
                $added[] = $packRecipe;
            } elseif ($packRecipe->willRetire()) {
                $packRecipe->markRetired();
                $retired[] = $packRecipe;
            }
        }
        $pack->markPublished();
        $this->entityManager->flush();
        foreach ($corrected as $recipe) {
            $this->changes->saved($recipe);
        }

        $subscribers = $this->subscriberIds($pack);
        if ([] !== $retired) {
            $ids = array_map(static fn (PackRecipe $r): string => (string) $r->recipe()?->getId()->toRfc4122(), $retired);
            $this->clearUpcomingMeals($subscribers, $ids);
            $this->entityManager->getConnection()->executeStatement(
                "DELETE FROM library_entry WHERE origin = 'pack' AND recipe_id IN (:recipes)",
                ['recipes' => $ids],
                ['recipes' => ArrayParameterType::STRING],
            );
        }
        if ([] !== $subscribers && ([] !== $added || [] !== $corrected)) {
            $recipes = $this->recipesOf($added);
            $this->addEntries($pack, $recipes);
            // A fix can bring new ingredients, and changes what households' notes make of it.
            $this->arrived(array_values(array_filter(array_map(fn (string $id): ?Household => $this->entityManager->find(Household::class, Uuid::fromString($id)), $subscribers))), [...$recipes, ...$corrected]);
        }
        $this->forgetEntries();

        return ['added' => \count($added), 'corrected' => \count($corrected), 'retired' => \count($retired)];
    }

    /** The whole pack goes: from every library, and from menus from today on. Past menus keep its recipes. */
    public function retire(Pack $pack): void
    {
        $this->clearUpcomingMeals($this->subscriberIds($pack), $this->recipeIds($pack));
        $this->entityManager->getConnection()->executeStatement('DELETE FROM pack_subscription WHERE pack_id = :pack', ['pack' => $pack->getId()->toRfc4122()]);
        $pack->retire();
        $this->entityManager->flush();
        $this->forgetEntries();
    }

    /**
     * A recipe of one of the household's packs saved from the same link as $normalizedUrl
     * (a household doesn't extract again what a pack already gave it).
     *
     * @return array{Recipe, Pack}|null
     */
    public function fromSameLink(Household $household, string $normalizedUrl): ?array
    {
        /** @var list<LibraryEntry> $found */
        $found = $this->entityManager->createQueryBuilder()
            ->select('e')->from(LibraryEntry::class, 'e')
            ->join('e.recipe', 'r')->join('r.source', 's')
            ->where('e.household = :household')->andWhere('e.origin = :pack')->andWhere('e.state <> :hidden')
            ->andWhere('s.normalizedUrl = :url')
            ->setParameter('household', $household->getId(), 'uuid')
            ->setParameter('pack', LibraryOrigin::Pack->value)
            ->setParameter('hidden', LibraryEntryState::Hidden->value)
            ->setParameter('url', $normalizedUrl)
            ->setMaxResults(1)
            ->getQuery()->getResult();
        $entry = $found[0] ?? null;
        $pack = $entry?->getSubscription()?->getPack();

        return null !== $entry && null !== $pack ? [$entry->getRecipe(), $pack] : null;
    }

    /**
     * Pack copies of recipes the household also has from the same link are shadowed; the others
     * show (hidden ones stay hidden). After the household's own recipes or its pack entries changed.
     *
     * @param list<string> $householdIds
     */
    public function refreshShadows(array $householdIds): void
    {
        self::refreshShadowsWith($this->entityManager->getConnection(), $householdIds);
    }

    /**
     * refreshShadows() with only a connection, for Doctrine listeners.
     *
     * @param list<string> $householdIds
     */
    public static function refreshShadowsWith(Connection $connection, array $householdIds): void
    {
        if ([] === $householdIds) {
            return;
        }
        $connection->executeStatement(
            "UPDATE library_entry e SET state = CASE WHEN EXISTS (
                    SELECT 1 FROM recipe own JOIN source os ON os.id = own.source_id, recipe pr JOIN source ps ON ps.id = pr.source_id
                     WHERE pr.id = e.recipe_id AND own.household_id = e.household_id AND os.normalized_url = ps.normalized_url
                ) THEN 'shadowed' ELSE 'visible' END
              WHERE e.origin = 'pack' AND e.state <> 'hidden' AND e.household_id IN (:households)",
            ['households' => $householdIds],
            ['households' => ArrayParameterType::STRING],
        );
    }

    /**
     * Gives the recipes to the households that have the pack (only $household, when given):
     * entries that already exist (hidden ones too) are left as they are.
     *
     * @param list<Recipe> $recipes
     */
    private function addEntries(Pack $pack, array $recipes, ?Household $household = null): void
    {
        if ([] === $recipes) {
            return;
        }
        $connection = $this->entityManager->getConnection();
        $parameters = ['pack' => $pack->getId()->toRfc4122(), 'recipes' => array_map(static fn (Recipe $r): string => $r->getId()->toRfc4122(), $recipes)];
        $types = ['recipes' => ArrayParameterType::STRING];
        $only = '';
        if (null !== $household) {
            $only = ' AND s.household_id = :household';
            $parameters['household'] = $household->getId()->toRfc4122();
        }
        $connection->executeStatement(
            "INSERT INTO library_entry (id, household_id, recipe_id, origin, state, favorite, plan_next, created_at, subscription_id)
             SELECT gen_random_uuid(), s.household_id, r.id, 'pack', 'visible', false, false, NOW(), s.id
               FROM pack_subscription s, recipe r
              WHERE s.pack_id = :pack AND r.id IN (:recipes)".$only.'
             ON CONFLICT (household_id, recipe_id) DO NOTHING',
            $parameters,
            $types,
        );
        $this->refreshShadows(null !== $household ? [$household->getId()->toRfc4122()] : $this->subscriberIds($pack));
    }

    /**
     * Recipes that just reached households: their ingredients join each household's catalog (so
     * shopping lists place them, and the household can fix them), and they are judged against
     * its notes.
     *
     * @param list<Household> $households
     * @param list<Recipe>    $recipes
     */
    private function arrived(array $households, array $recipes): void
    {
        $seen = [];
        foreach ($recipes as $recipe) {
            foreach ($recipe->getIngredients() as $line) {
                $key = $line->getCanonicalKey();
                if (null !== $key && '' !== $key && !str_starts_with($key, 'x_')) {
                    $seen[$key] ??= ['name' => $line->getName() ?? $line->getRawText(), 'language' => $recipe->getLanguage()->value];
                }
            }
        }
        foreach ($households as $household) {
            $this->catalog->forKeys($household, $seen);
            $this->notes->notesSaved($household, $this->profiles->forHousehold($household)?->getNotes());
        }
    }

    /**
     * Empties the households' meals from today on that have one of the recipes (as their dish or
     * their second dish), unless already eaten. Leftovers of an emptied meal are emptied with it:
     * they have its recipe.
     *
     * @param list<string> $householdIds
     * @param list<string> $recipeIds
     */
    private function clearUpcomingMeals(array $householdIds, array $recipeIds): void
    {
        if ([] === $householdIds || [] === $recipeIds) {
            return;
        }
        $connection = $this->entityManager->getConnection();
        $parameters = ['households' => $householdIds, 'recipes' => $recipeIds];
        $types = ['households' => ArrayParameterType::STRING, 'recipes' => ArrayParameterType::STRING];
        $upcoming = 'date >= CURRENT_DATE AND cooked IS NOT TRUE AND plan_id IN (SELECT id FROM meal_plan WHERE household_id IN (:households))';
        $connection->executeStatement(
            "UPDATE meal_plan_entry SET recipe_id = NULL, side_id = NULL, leftover_of_id = NULL, reasons = '[]', side_reasons = '[]'
              WHERE recipe_id IN (:recipes) AND ".$upcoming,
            $parameters,
            $types,
        );
        $connection->executeStatement(
            "UPDATE meal_plan_entry SET side_id = NULL, side_reasons = '[]' WHERE side_id IN (:recipes) AND ".$upcoming,
            $parameters,
            $types,
        );
    }

    /**
     * The statements above change library entries in the database: recipes already loaded look
     * theirs up again. (Entries are left managed: recipes hold them, and a detached one would be
     * inserted again on the next flush.).
     */
    private function forgetEntries(): void
    {
        foreach ($this->entityManager->getUnitOfWork()->getIdentityMap()[Recipe::class] ?? [] as $recipe) {
            if ($recipe instanceof Recipe) {
                $recipe->forgetEntries();
            }
        }
    }

    private static function int(mixed $value): int
    {
        return is_numeric($value) ? (int) $value : 0;
    }

    private function packEntry(Household $household, Recipe $recipe): LibraryEntry
    {
        $entry = $recipe->entryFor($household);
        if (null === $entry || LibraryOrigin::Pack !== $entry->getOrigin()) {
            throw new \DomainException('Only a recipe that came with a pack can be hidden or shown again.');
        }

        return $entry;
    }

    /** @return list<string> */
    private function subscriberIds(Pack $pack): array
    {
        return array_map(static fn (mixed $id): string => \is_scalar($id) ? (string) $id : '', $this->entityManager->getConnection()->fetchFirstColumn(
            'SELECT household_id FROM pack_subscription WHERE pack_id = :pack',
            ['pack' => $pack->getId()->toRfc4122()],
        ));
    }

    /** @return list<string> every recipe the pack has had */
    private function recipeIds(Pack $pack): array
    {
        return array_values(array_filter(array_map(static fn (PackRecipe $r): ?string => $r->recipe()?->getId()->toRfc4122(), $pack->getRecipes())));
    }

    /**
     * @param list<PackRecipe> $packRecipes
     *
     * @return list<Recipe>
     */
    private function recipesOf(array $packRecipes): array
    {
        return array_values(array_filter(array_map(static fn (PackRecipe $r): ?Recipe => $r->recipe(), $packRecipes)));
    }
}
