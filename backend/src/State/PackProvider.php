<?php

declare(strict_types=1);

namespace App\State;

use ApiPlatform\Metadata\CollectionOperationInterface;
use ApiPlatform\Metadata\Operation;
use ApiPlatform\State\ProviderInterface;
use App\ApiResource\PackRecipeView;
use App\ApiResource\PackView;
use App\Entity\Household;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Enum\Language;
use App\Enum\LibraryEntryState;
use App\Library\Packs;
use App\Repository\PackRepository;
use App\Security\CurrentHousehold;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Uid\Uuid;

/** @implements ProviderInterface<PackView> */
final readonly class PackProvider implements ProviderInterface
{
    public function __construct(
        private PackRepository $packs,
        private Packs $library,
        private CurrentHousehold $current,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @return PackView|list<PackView> */
    public function provide(Operation $operation, array $uriVariables = [], array $context = []): PackView|array
    {
        $household = $this->current->household();
        $added = [];
        foreach ($this->library->subscriptions($household) as $subscription) {
            $added[$subscription->getPack()->getId()->toRfc4122()] = true;
        }
        if ($operation instanceof CollectionOperationInterface) {
            $reader = Language::ofLocale($this->current->user()->getLocale());

            return array_map(fn (Pack $p): PackView => $this->view($p, $household, isset($added[$p->getId()->toRfc4122()]), false), $this->packs->published($reader));
        }
        $pack = self::find($this->packs, $uriVariables['id'] ?? null);

        return $this->view($pack, $household, isset($added[$pack->getId()->toRfc4122()]), true);
    }

    /** A published pack, or 404. */
    public static function find(PackRepository $packs, mixed $id): Pack
    {
        $id = $id instanceof \Stringable ? (string) $id : $id;
        $pack = \is_string($id) && Uuid::isValid($id) ? $packs->find(Uuid::fromString($id)) : null;
        if (null === $pack || !$pack->isPublished()) {
            throw new NotFoundHttpException('Not Found');
        }

        return $pack;
    }

    private function view(Pack $pack, Household $household, bool $added, bool $withRecipes): PackView
    {
        $recipes = array_values(array_filter($pack->publishedRecipes(), static fn (PackRecipe $r): bool => null !== $r->recipe()));
        $hidden = $added ? $this->hiddenIds($household, $pack) : [];

        $view = new PackView();
        $view->id = $pack->getId()->toRfc4122();
        $view->title = $pack->getTitle();
        $view->description = $pack->getDescription();
        $view->language = $pack->getLanguage()->value;
        $view->cover = null === $pack->getCoverPath() ? null : '/api/media/'.$pack->getCoverPath();
        $view->recipeCount = \count($recipes);
        $view->added = $added;
        $view->hiddenCount = \count($hidden);
        $view->updatedAt = $pack->getPublishedAt();
        if ($withRecipes) {
            $view->recipes = array_map(static function (PackRecipe $r) use ($hidden): PackRecipeView {
                $recipe = $r->recipe();
                \assert(null !== $recipe);

                return new PackRecipeView(
                    $recipe->getId()->toRfc4122(),
                    $recipe->getTitle(),
                    $recipe->getSource()?->getThumbnail(),
                    $recipe->getTotalMinutes(),
                    isset($recipe->getNutrition()['kcal']) ? (int) $recipe->getNutrition()['kcal'] : null,
                    isset($hidden[$recipe->getId()->toRfc4122()]),
                );
            }, $recipes);
        }

        return $view;
    }

    /** @return array<string, true> the pack's recipes the household hid, by id */
    private function hiddenIds(Household $household, Pack $pack): array
    {
        $ids = $this->entityManager->getConnection()->fetchFirstColumn(
            'SELECT e.recipe_id FROM library_entry e JOIN pack_subscription s ON s.id = e.subscription_id
              WHERE s.household_id = :household AND s.pack_id = :pack AND e.state = :hidden',
            ['household' => $household->getId()->toRfc4122(), 'pack' => $pack->getId()->toRfc4122(), 'hidden' => LibraryEntryState::Hidden->value],
        );

        return array_fill_keys(array_map(static fn (mixed $id): string => \is_scalar($id) ? (string) $id : '', $ids), true);
    }
}
