<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\Household;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\PackReport;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Entity\Source;
use App\Entity\User;
use App\Enum\Language;
use App\Enum\SourcePlatform;
use App\Enum\SourceStatus;
use App\Library\PackAuthoring;
use App\Library\UrlNormalizer;
use App\State\CreateSourceProcessor;
use Doctrine\ORM\EntityManagerInterface;

/** Recipe packs in households' libraries (docs/RECIPE-PACKS.md). */
final class PacksTest extends ApiTestCase
{
    use SignsInUsers;

    protected static ?bool $alwaysBootKernel = false;

    private Client $client;
    private User $ana;

    protected function setUp(): void
    {
        $this->client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->ana = $this->createUser('ana@example.com', 'Casa de Ana');
        $this->signIn($this->client, $this->ana);
    }

    public function testAddingAPackFillsTheLibraryAndSaysWhereTheRecipesCameFrom(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón']);
        $this->pack('Borrador', ['Nada'], publish: false);
        $this->pack('Pasta night', ['Carbonara'], Language::En);

        self::assertTrue($this->me()['offerPacks'], 'a new household with an empty library');
        /** @var list<array{title: string, recipeCount: int, added: bool}> $packs */
        $packs = $this->client->request('GET', '/api/packs')->toArray();
        self::assertSame(['Cenas rápidas', 'Pasta night'], array_column($packs, 'title'), 'published only, the reader\'s language first');
        self::assertSame([2, false], [$packs[0]['recipeCount'], $packs[0]['added']]);

        $this->client->request('POST', '/api/packs/'.$pack->getId().'/subscription');
        self::assertResponseStatusCodeSame(204);

        /** @var list<array{title: string, fromPack: array{id: string, title: string, added: bool}|null}> $recipes */
        $recipes = $this->client->request('GET', '/api/recipes')->toArray();
        self::assertEqualsCanonicalizing(['Salmón al horno', 'Pasta al limón'], array_column($recipes, 'title'));
        self::assertSame(['id' => $pack->getId()->toRfc4122(), 'title' => 'Cenas rápidas', 'added' => true], $recipes[0]['fromPack']);
        /** @var list<array{added: bool}> $packs */
        $packs = $this->client->request('GET', '/api/packs')->toArray();
        self::assertTrue($packs[0]['added']);
        self::assertFalse($this->me()['offerPacks'], 'offered once');
    }

    public function testSkippingThePacksIsRemembered(): void
    {
        $this->pack('Cenas rápidas', ['Salmón al horno']);
        $this->client->request('PATCH', '/api/me', ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => ['offerPacks' => false]]);
        self::assertResponseIsSuccessful();
        self::assertFalse($this->me()['offerPacks']);
    }

    public function testFavouritesRatingsAndNotesAreEachHouseholds(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón']);
        $leo = $this->createUser('leo@example.com', 'Casa de Leo');
        // Ana's client last: the response assertions read the last client made.
        $this->subscribe($pack, $leo);
        $this->subscribe($pack, $this->ana);
        $salmon = $this->recipeId('Salmón al horno');

        $this->client->request('PATCH', '/api/recipes/'.$salmon, ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => [
            'favorite' => true, 'rating' => 5, 'householdNote' => 'Con menos sal',
        ]]);
        self::assertResponseIsSuccessful();
        $mine = $this->client->request('GET', '/api/recipes/'.$salmon)->toArray();
        self::assertSame([true, 5, 'Con menos sal'], [$mine['favorite'], $mine['rating'], $mine['householdNote']]);
        self::assertSame(['Salmón al horno'], array_column($this->client->request('GET', '/api/recipes?favorite=true')->toArray(), 'title'));

        $leosClient = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($leosClient, $leo);
        $theirs = $leosClient->request('GET', '/api/recipes/'.$salmon)->toArray();
        self::assertFalse($theirs['favorite']);
        self::assertArrayNotHasKey('rating', $theirs);
        self::assertArrayNotHasKey('householdNote', $theirs);
        self::assertSame([], $leosClient->request('GET', '/api/recipes?favorite=true')->toArray());
    }

    public function testAPacksRecipesOpenBeforeItIsAdded(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno']);
        $unpublished = $this->packRecipe($pack, 'Pasta al limón')->recipe();
        $published = $pack->getRecipes()[0]->recipe();
        $draft = $this->pack('Borrador', ['Nada'], publish: false)->getRecipes()[0]->recipe();
        self::assertNotNull($unpublished);
        self::assertNotNull($published);
        self::assertNotNull($draft);

        /** @var array{title: string, ingredients: list<mixed>, fromPack: array{id: string, title: string, added: bool}|null} $recipe */
        $recipe = $this->client->request('GET', '/api/recipes/'.$published->getId())->toArray();
        self::assertSame(['Salmón al horno', 1], [$recipe['title'], \count($recipe['ingredients'])]);
        self::assertSame(['id' => $pack->getId()->toRfc4122(), 'title' => 'Cenas rápidas', 'added' => false], $recipe['fromPack']);
        self::assertSame([], $this->titles(), 'read, not in the library');

        $this->client->request('GET', '/api/recipes/'.$unpublished->getId());
        self::assertResponseStatusCodeSame(404, 'not published in the pack yet');
        $this->client->request('GET', '/api/recipes/'.$draft->getId());
        self::assertResponseStatusCodeSame(404, 'nor its pack');

        $this->client->request('PATCH', '/api/recipes/'.$published->getId(), ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => ['favorite' => true]]);
        self::assertResponseStatusCodeSame(404, 'only read');
        $this->client->request('POST', '/api/meal-plans/choose', ['json' => ['date' => new \DateTimeImmutable('tomorrow')->format('Y-m-d'), 'slot' => 'dinner', 'recipe' => $published->getId()->toRfc4122()]]);
        self::assertResponseStatusCodeSame(422);

        $this->subscribe($pack, $this->ana);
        /** @var array{fromPack: array{added: bool}} $recipe */
        $recipe = $this->client->request('GET', '/api/recipes/'.$published->getId())->toArray();
        self::assertTrue($recipe['fromPack']['added']);
    }

    public function testPackRecipesCantBeEditedOrDeleted(): void
    {
        $this->subscribe($this->pack('Cenas rápidas', ['Salmón al horno']), $this->ana);
        $salmon = $this->recipeId('Salmón al horno');

        $this->client->request('PATCH', '/api/recipes/'.$salmon, ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => ['title' => 'Mi salmón']]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('PATCH', '/api/recipes/'.$salmon, ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => [
            'ingredients' => [['rawText' => '1 kg de salmón']],
        ]]);
        self::assertResponseStatusCodeSame(403);
        $this->client->request('DELETE', '/api/recipes/'.$salmon);
        self::assertResponseStatusCodeSame(403);

        /** @var array{title: string, ingredients: list<mixed>} $recipe */
        $recipe = $this->client->request('GET', '/api/recipes/'.$salmon)->toArray();
        self::assertSame(['Salmón al horno', 1], [$recipe['title'], \count($recipe['ingredients'])]);
    }

    public function testHidingARecipeTakesItOffTheMenuAndOutOfLaterSyncs(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón']);
        $this->subscribe($pack, $this->ana);
        $salmon = $this->recipeId('Salmón al horno');
        $today = new \DateTimeImmutable('today')->format('Y-m-d');
        $this->choose($today, $salmon);

        $this->client->request('POST', '/api/recipes/'.$salmon.'/library', ['json' => ['hidden' => true]]);
        self::assertResponseStatusCodeSame(204);
        self::assertSame(['Pasta al limón'], $this->titles());
        self::assertNull($this->meal($today)['recipe'] ?? null, 'off the menu from today on');
        /** @var array{hiddenCount: int, recipes: list<array{hidden: bool}>} $view */
        $view = $this->client->request('GET', '/api/packs/'.$pack->getId())->toArray();
        self::assertSame(1, $view['hiddenCount']);
        self::assertSame([true, false], array_column($view['recipes'], 'hidden'));

        $this->addAndPublish($pack, 'Gazpacho');
        self::assertEqualsCanonicalizing(['Pasta al limón', 'Gazpacho'], $this->titles(), 'still hidden after a publish');

        $this->client->request('POST', '/api/recipes/'.$salmon.'/library', ['json' => ['hidden' => false]]);
        self::assertResponseStatusCodeSame(204);
        self::assertEqualsCanonicalizing(['Salmón al horno', 'Pasta al limón', 'Gazpacho'], $this->titles());
    }

    public function testLeavingAPackKeepsThePastMenus(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón']);
        $this->subscribe($pack, $this->ana);
        $salmon = $this->recipeId('Salmón al horno');
        $pasta = $this->recipeId('Pasta al limón');
        $lastWeek = new \DateTimeImmutable('-7 days')->format('Y-m-d');
        $tomorrow = new \DateTimeImmutable('tomorrow')->format('Y-m-d');
        $this->choose($lastWeek, $salmon);
        $this->choose($tomorrow, $pasta);

        $this->client->request('DELETE', '/api/packs/'.$pack->getId().'/subscription');
        self::assertResponseStatusCodeSame(204);

        self::assertSame([], $this->titles());
        self::assertNull($this->meal($tomorrow)['recipe'] ?? null);
        /** @var array{recipe?: array{id: string}|null} $past */
        $past = $this->meal($lastWeek);
        self::assertSame($salmon, $past['recipe']['id'] ?? null, 'past weeks keep it');
        $this->client->request('GET', '/api/recipes/'.$salmon);
        self::assertResponseIsSuccessful('a past meal still opens its recipe');
        /** @var array{fromPack: array{added: bool}|null} $left */
        $left = $this->client->request('GET', '/api/recipes/'.$pasta)->toArray();
        self::assertFalse($left['fromPack']['added'] ?? null, 'it opens as any recipe of a pack not added');
    }

    public function testPublishingAddsAndRetiresRecipesForEveryHouseholdThatHasThePack(): void
    {
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pizza']);
        $this->subscribe($pack, $this->ana);
        $pizza = $this->recipeId('Pizza');
        $tomorrow = new \DateTimeImmutable('tomorrow')->format('Y-m-d');
        $this->choose($tomorrow, $pizza);

        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $pack = $entityManager->find(Pack::class, $pack->getId());
        self::assertNotNull($pack);
        $authoring = self::getContainer()->get(PackAuthoring::class);
        foreach ($pack->getRecipes() as $packRecipe) {
            if ('Pizza' === $packRecipe->recipe()?->getTitle()) {
                $authoring->retireOnPublish($packRecipe);
            }
        }
        self::assertEqualsCanonicalizing(['Salmón al horno', 'Pizza'], $this->titles(), 'nothing changes until it is published');
        $this->addAndPublish($pack, 'Gazpacho');

        self::assertEqualsCanonicalizing(['Salmón al horno', 'Gazpacho'], $this->titles());
        self::assertNull($this->meal($tomorrow)['recipe'] ?? null, 'a retired recipe leaves the menus from today on');
        self::assertSame(2, $this->client->request('GET', '/api/packs/'.$pack->getId())->toArray()['recipeCount']);
    }

    public function testTheHouseholdsOwnCopyWinsAndALinkFromAPackIsntSavedAgain(): void
    {
        $this->ownRecipe('Mi salmón', 'https://recetas.example/salmon');
        $pack = $this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón']);
        $this->subscribe($pack, $this->ana);
        self::assertEqualsCanonicalizing(['Mi salmón', 'Pasta al limón'], $this->titles(), 'the pack\'s salmon hides behind ours');

        $response = $this->client->request('POST', '/api/sources', ['json' => ['url' => 'https://recetas.example/pasta-al-limon']]);
        self::assertResponseStatusCodeSame(422);
        /** @var array{violations: list<array{code: string, payload: array{recipe: string, pack: array{title: string}}}>} $error */
        $error = $response->toArray(false);
        $violation = $error['violations'][0];
        self::assertSame(CreateSourceProcessor::IN_PACK_ERROR, $violation['code']);
        self::assertSame($this->recipeId('Pasta al limón'), $violation['payload']['recipe']);
        self::assertSame('Cenas rápidas', $violation['payload']['pack']['title']);

        $this->client->request('DELETE', '/api/recipes/'.$this->recipeId('Mi salmón'));
        self::assertResponseStatusCodeSame(204);
        self::assertEqualsCanonicalizing(['Salmón al horno', 'Pasta al limón'], $this->titles(), 'without ours, the pack\'s shows');
    }

    public function testAMistakeInAPackRecipeIsReported(): void
    {
        $this->subscribe($this->pack('Cenas rápidas', ['Salmón al horno']), $this->ana);
        $this->client->request('POST', '/api/recipes/'.$this->recipeId('Salmón al horno').'/report', ['json' => ['kind' => 'amount', 'text' => ' Son 400 g, no 300 g. ']]);
        self::assertResponseStatusCodeSame(204);

        $reports = self::getContainer()->get(EntityManagerInterface::class)->getRepository(PackReport::class)->findAll();
        self::assertCount(1, $reports);
        self::assertSame(['amount', 'Son 400 g, no 300 g.', 'Cenas rápidas'], [$reports[0]->getKind()->value, $reports[0]->getText(), $reports[0]->getPack()->getTitle()]);

        $own = $this->ownRecipe('Mi tortilla', 'https://recetas.example/tortilla');
        $this->client->request('POST', '/api/recipes/'.$own.'/report', ['json' => ['kind' => 'other']]);
        self::assertResponseStatusCodeSame(422);
    }

    public function testThePlannerUsesPackRecipes(): void
    {
        $this->subscribe($this->pack('Cenas rápidas', ['Salmón al horno', 'Pasta al limón', 'Gazpacho']), $this->ana);
        $monday = new \DateTimeImmutable('monday next week');
        /** @var array{entries: list<array{recipe?: array{title: string}|null}>} $plan */
        $plan = $this->client->request('POST', '/api/meal-plans', ['json' => [
            'weekStart' => $monday->format('Y-m-d'),
            'slots' => [['date' => $monday->format('Y-m-d'), 'slot' => 'dinner'], ['date' => $monday->modify('+1 day')->format('Y-m-d'), 'slot' => 'dinner']],
        ]])->toArray();
        $planned = array_map(static fn (array $e): ?string => $e['recipe']['title'] ?? null, $plan['entries']);
        self::assertCount(2, array_filter($planned));
        self::assertEmpty(array_diff(array_filter($planned), ['Salmón al horno', 'Pasta al limón', 'Gazpacho']));
    }

    // —— Helpers ————————————————————————————————————————————————

    /**
     * A published pack (unless told not to) whose recipes come from https://recetas.example/<slug of the title>.
     *
     * @param list<string> $recipes
     */
    private function pack(string $title, array $recipes, Language $language = Language::Es, bool $publish = true): Pack
    {
        $authoring = self::getContainer()->get(PackAuthoring::class);
        $pack = $authoring->create($title, $language, 'Un pack de prueba.');
        foreach ($recipes as $recipeTitle) {
            $this->packRecipe($pack, $recipeTitle);
        }
        if ($publish) {
            $authoring->markAllReady($pack);
            $authoring->publish($pack);
        }

        return $pack;
    }

    private function addAndPublish(Pack $pack, string $title): void
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $pack = $entityManager->find(Pack::class, $pack->getId());
        self::assertNotNull($pack);
        $this->packRecipe($pack, $title);
        $authoring = self::getContainer()->get(PackAuthoring::class);
        $authoring->markAllReady($pack);
        $authoring->publish($pack);
    }

    /** As if its link had been extracted. */
    private function packRecipe(Pack $pack, string $title): PackRecipe
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $source = $this->source($pack->getHousehold(), $title);
        $recipe = $this->recipe($pack->getHousehold(), $source, $title);
        $packRecipe = new PackRecipe($pack, $source);
        $entityManager->persist($packRecipe);
        $entityManager->flush();
        $entityManager->refresh($source);
        self::assertSame($recipe, $packRecipe->recipe());

        return $packRecipe;
    }

    private function ownRecipe(string $title, string $url): string
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $household = $entityManager->find(Household::class, $this->ana->getHousehold()->getId());
        self::assertNotNull($household);
        $slug = basename($url);

        return $this->recipe($household, $this->source($household, $slug), $title)->getId()->toRfc4122();
    }

    private function source(Household $household, string $title): Source
    {
        $slug = strtr(mb_strtolower(explode(' ', $title)[0]), ['ó' => 'o', 'í' => 'i']);
        if (str_starts_with(mb_strtolower($title), 'pasta')) {
            $slug = 'pasta-al-limon';
        }
        $url = 'https://recetas.example/'.$slug;
        $source = new Source($household, $url, self::getContainer()->get(UrlNormalizer::class)->normalize($url), SourcePlatform::Web, null);
        $source->setStatus(SourceStatus::Ready);
        self::getContainer()->get(EntityManagerInterface::class)->persist($source);

        return $source;
    }

    private function recipe(Household $household, Source $source, string $title): Recipe
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $recipe = new Recipe();
        $recipe->assignHousehold($household);
        $recipe->setSource($source);
        $recipe->setTitle($title);
        $recipe->setCookMinutes(20);
        $ingredient = new RecipeIngredient();
        $ingredient->setRawText('1 cebolla');
        $ingredient->setCanonicalKey('onion');
        $recipe->setIngredients([$ingredient]);
        $entityManager->persist($recipe);
        $entityManager->flush();

        return $recipe;
    }

    private function subscribe(Pack $pack, User $user): void
    {
        $client = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->signIn($client, $user);
        $client->request('POST', '/api/packs/'.$pack->getId().'/subscription');
        self::assertResponseStatusCodeSame(204);
        $this->client = $user === $this->ana ? $client : $this->client;
    }

    /** @return array{offerPacks: bool} */
    private function me(): array
    {
        /** @var array{offerPacks: bool} $me */
        $me = $this->client->request('GET', '/api/me')->toArray();

        return $me;
    }

    /** @return list<array{id: string, title: string}> */
    private function recipes(): array
    {
        /** @var list<array{id: string, title: string}> $recipes */
        $recipes = $this->client->request('GET', '/api/recipes')->toArray();

        return $recipes;
    }

    /** @return list<string> */
    private function titles(): array
    {
        return array_column($this->recipes(), 'title');
    }

    private function recipeId(string $title): string
    {
        $found = array_values(array_filter($this->recipes(), static fn (array $r): bool => $r['title'] === $title));
        self::assertCount(1, $found, $title);

        return $found[0]['id'];
    }

    private function choose(string $date, string $recipe): void
    {
        $this->client->request('POST', '/api/meal-plans/choose', ['json' => ['date' => $date, 'slot' => 'dinner', 'recipe' => $recipe]]);
        self::assertResponseIsSuccessful();
    }

    /** @return array{date: string, slot: string, recipe?: array{id: string}|null} the dinner on that day */
    private function meal(string $date): array
    {
        /** @var list<array{entries: list<array{date: string, slot: string, recipe?: array{id: string}|null}>}> $plans */
        $plans = $this->client->request('GET', '/api/meal-plans?week='.$date)->toArray();
        foreach ($plans[0]['entries'] ?? [] as $entry) {
            if ($entry['date'] === $date && 'dinner' === $entry['slot']) {
                return $entry;
            }
        }
        self::fail('No dinner on '.$date);
    }
}
