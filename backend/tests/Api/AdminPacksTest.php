<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\Admin;
use App\Entity\ExtractionRun;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Entity\Source;
use App\Entity\User;
use App\Enum\SourceStatus;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Uid\Uuid;

/** The back office's API (docs/RECIPE-PACKS.md): admins write packs, households get them. */
final class AdminPacksTest extends ApiTestCase
{
    use SignsInUsers;

    protected static ?bool $alwaysBootKernel = false;

    private Client $admin;
    private Client $household;
    private User $ana;

    protected function setUp(): void
    {
        $this->household = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
        $this->ana = $this->createUser('ana@example.com', 'Casa de Ana');
        $this->signIn($this->household, $this->ana);

        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $admin = new Admin('equipo@tabooki.xyz', 'Equipo');
        $admin->setPassword(self::getContainer()->get(UserPasswordHasherInterface::class)->hashPassword($admin, 'admin-password-123'));
        $entityManager->persist($admin);
        $entityManager->flush();
        $this->admin = self::createClient([], ['headers' => ['Accept' => 'application/json']]);
    }

    public function testAdminsAndHouseholdsHaveSeparateAccounts(): void
    {
        self::assertSame(401, $this->household->request('GET', '/api/admin/packs')->getStatusCode(), 'a household\'s session is not an admin\'s');
        self::assertSame(401, $this->household->request('POST', '/api/admin/login', ['json' => ['email' => 'ana@example.com', 'password' => 'secret-password']])->getStatusCode(), 'nor its password');

        self::assertSame(401, $this->admin->request('POST', '/api/admin/login', ['json' => ['email' => 'equipo@tabooki.xyz', 'password' => 'wrong']])->getStatusCode());
        $me = $this->signInAdmin();
        self::assertSame(['equipo@tabooki.xyz', 'Equipo'], [$me['email'], $me['name']]);
        self::assertSame(401, $this->admin->request('GET', '/api/recipes')->getStatusCode(), 'an admin is not let into the app');

        $this->admin->request('POST', '/api/admin/logout');
        self::assertSame(401, $this->admin->request('GET', '/api/admin/me')->getStatusCode());
    }

    public function testWritingAPackFromLinksToPublishing(): void
    {
        $this->signInAdmin();
        $pack = $this->packCall('POST', '/api/admin/packs', ['title' => 'Cenas rápidas', 'language' => 'es', 'description' => 'Listas en 30 minutos.']);
        self::assertSame(['draft', 0], [$pack['status'], $pack['recipeCount']]);

        $links = $this->linksCall('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ["https://recetas.example/salmon\nhttps://recetas.example/pasta", 'nada', 'https://recetas.example/salmon']]);
        self::assertSame([['extracting', 'extracting'], ['nada']], [array_column($links['added'], 'state'), $links['invalid']]);
        self::assertSame(['https://recetas.example/salmon'], $this->linksCall('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/salmon']])['already']);

        $this->extracted('https://recetas.example/salmon', 'Salmón al horno');
        $this->extracted('https://recetas.example/pasta', 'Pasta al limón');
        $detail = $this->packCall('GET', '/api/admin/packs/'.$pack['id']);
        self::assertSame(['review', 'review'], array_column($detail['recipes'], 'state'));
        self::assertSame(2, $detail['pending']['inReview']);

        $salmon = $detail['recipes'][0];
        $detail = $this->packCall('POST', '/api/admin/pack-recipes/'.$salmon['id'].'/ready');
        self::assertSame(['ready', 'review'], array_column($detail['recipes'], 'state'));

        self::assertSame(404, $this->household->request('GET', '/api/packs/'.$pack['id'])->getStatusCode(), 'a draft pack is the back office\'s');
        $detail = $this->packCall('POST', '/api/admin/packs/'.$pack['id'].'/publish');
        self::assertSame(['published', 1, 0], [$detail['status'], $detail['recipeCount'], $detail['changes']]);

        self::assertSame(204, $this->household->request('POST', '/api/packs/'.$pack['id'].'/subscription')->getStatusCode());
        self::assertSame(['Salmón al horno'], $this->titles(), 'the recipe still in review isn\'t sent');
        self::assertSame(1, $this->packsCall('GET', '/api/admin/packs')[0]['households']);
    }

    public function testSeveralRecipesAreMarkedReadyAtOnce(): void
    {
        $this->signInAdmin();
        $pack = $this->packCall('POST', '/api/admin/packs', ['title' => 'La semana resuelta', 'language' => 'es']);
        $this->linksCall('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/lentejas', 'https://recetas.example/tortilla', 'https://recetas.example/pisto', 'https://recetas.example/merluza']]);
        $this->extracted('https://recetas.example/lentejas', 'Lentejas');
        $this->extracted('https://recetas.example/tortilla', 'Tortilla');
        $this->extracted('https://recetas.example/pisto', 'Pisto');
        $recipes = $this->packCall('GET', '/api/admin/packs/'.$pack['id'])['recipes'];
        self::assertSame(['review', 'review', 'review', 'extracting'], array_column($recipes, 'state'));

        $detail = $this->packCall('POST', '/api/admin/packs/'.$pack['id'].'/ready', ['ids' => [$recipes[0]['id'], $recipes[2]['id'], $recipes[3]['id']]]);
        self::assertSame(['ready', 'review', 'ready', 'extracting'], array_column($detail['recipes'], 'state'), 'only the chosen ones waiting for review');
        self::assertSame(1, $detail['pending']['inReview']);

        self::assertSame(422, $this->admin->request('POST', '/api/admin/packs/'.$pack['id'].'/ready', ['json' => ['ids' => []]])->getStatusCode());
    }

    public function testFixesToAPublishedRecipeWaitForThePublish(): void
    {
        [$pack, $recipeId] = $this->publishedPack();
        $this->household->request('POST', '/api/packs/'.$pack.'/subscription');

        $edited = $this->recipeCall('PATCH', '/api/admin/recipes/'.$recipeId, ['title' => 'Salmón al horno con patatas', 'servings' => 2, 'favorite' => true]);
        self::assertSame(['title' => 'Salmón al horno con patatas', 'servings' => 2], $edited['corrections'], 'what a household made of it isn\'t the admin\'s');
        self::assertSame('Salmón al horno', $edited['recipe']['title']);
        self::assertSame('corrected', $edited['packRecipe']['state']);
        self::assertSame(['Salmón al horno'], $this->titles(), 'households see it as published');

        self::assertSame(422, $this->admin->request('PATCH', '/api/admin/recipes/'.$recipeId, ['headers' => ['Content-Type' => 'application/merge-patch+json'], 'json' => ['servings' => 0]])->getStatusCode());

        $detail = $this->packCall('POST', '/api/admin/packs/'.$pack.'/publish');
        self::assertSame(0, $detail['changes']);
        self::assertSame(['Salmón al horno con patatas'], $this->titles());
        $after = $this->recipeCall('GET', '/api/admin/recipes/'.$recipeId);
        self::assertSame([null, 'published', 2], [$after['corrections'], $after['packRecipe']['state'], $after['recipe']['servings']]);
    }

    public function testDraftsAreEditedRightAwayAndCanBeDeleted(): void
    {
        $this->signInAdmin();
        $pack = $this->packCall('POST', '/api/admin/packs', ['title' => 'Cuchara', 'language' => 'es']);
        $this->linksCall('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/lentejas']]);
        $recipe = $this->extracted('https://recetas.example/lentejas', 'Lentejas');

        $edited = $this->recipeCall('PATCH', '/api/admin/recipes/'.$recipe, ['title' => 'Lentejas estofadas', 'ingredients' => [['rawText' => '300 g de lentejas'], ['rawText' => '1 chorizo']]]);
        self::assertSame([null, 'Lentejas estofadas', 2], [$edited['corrections'], $edited['recipe']['title'], \count($edited['recipe']['ingredients'])]);

        self::assertSame(204, $this->admin->request('DELETE', '/api/admin/pack-recipes/'.$edited['packRecipe']['id'])->getStatusCode());
        self::assertSame([], $this->packCall('GET', '/api/admin/packs/'.$pack['id'])['recipes']);
        self::assertNull(self::getContainer()->get(EntityManagerInterface::class)->find(Recipe::class, Uuid::fromString($recipe)));
    }

    public function testRetiringARecipeSaysWhichMenusItLeaves(): void
    {
        [$pack, $recipeId] = $this->publishedPack();
        $this->household->request('POST', '/api/packs/'.$pack.'/subscription');
        self::assertSame(200, $this->household->request('POST', '/api/meal-plans/choose', ['json' => ['date' => new \DateTimeImmutable('tomorrow')->format('Y-m-d'), 'slot' => 'dinner', 'recipe' => $recipeId]])->getStatusCode());

        $packRecipe = $this->packCall('GET', '/api/admin/packs/'.$pack)['recipes'][0]['id'];
        self::assertSame(409, $this->admin->request('DELETE', '/api/admin/pack-recipes/'.$packRecipe)->getStatusCode(), 'households have it: retire it instead');
        $detail = $this->packCall('POST', '/api/admin/pack-recipes/'.$packRecipe.'/retire', ['retire' => true]);
        self::assertSame(['retiring'], array_column($detail['recipes'], 'state'));
        self::assertSame([['recipe' => $recipeId, 'title' => 'Salmón al horno', 'households' => 1]], $detail['pending']['planned']);

        $detail = $this->packCall('POST', '/api/admin/packs/'.$pack.'/publish');
        self::assertSame([[], 0], [$detail['recipes'], $detail['recipeCount']]);
        self::assertSame([], $this->titles());
    }

    public function testReportsAreReadAndResolved(): void
    {
        [$pack, $recipeId] = $this->publishedPack();
        $this->household->request('POST', '/api/packs/'.$pack.'/subscription');
        $this->household->request('POST', '/api/recipes/'.$recipeId.'/report', ['json' => ['kind' => 'step', 'text' => 'El paso 2 va antes.']]);

        $reports = $this->reportsCall('GET', '/api/admin/reports');
        self::assertCount(1, $reports);
        self::assertSame(['step', 'El paso 2 va antes.', 'Salmón al horno', 'Cuchara de siempre', 'Casa de Ana', null], [
            $reports[0]['kind'], $reports[0]['text'], $reports[0]['recipe']['title'], $reports[0]['pack']['title'], $reports[0]['household'], $reports[0]['resolvedAt'] ?? null,
        ]);
        $resolved = $this->reportCall('POST', '/api/admin/reports/'.$reports[0]['id'].'/resolve');
        self::assertNotNull($resolved['resolvedAt']);
    }

    public function testCoversAndCosts(): void
    {
        [$pack] = $this->publishedPack();
        $png = tempnam(sys_get_temp_dir(), 'cover');
        \assert(\is_string($png));
        // A 1x1 PNG.
        file_put_contents($png, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', true));
        $response = $this->admin->request('POST', '/api/admin/packs/'.$pack.'/cover', [
            'headers' => ['Content-Type' => 'multipart/form-data'],
            'extra' => ['files' => ['file' => new UploadedFile($png, 'cover.png', 'image/png', null, true)]],
        ]);
        self::assertSame(200, $response->getStatusCode(), $response->getContent(false));
        /** @var array{cover: string} $detail */
        $detail = $response->toArray();
        self::assertStringStartsWith('/api/media/', $detail['cover']);
        self::assertSame(200, $this->household->request('GET', $detail['cover'])->getStatusCode(), 'a pack\'s cover is shown to every household');
        $adminCover = str_replace('/api/media/', '/api/admin/media/', $detail['cover']);
        self::assertSame(200, $this->admin->request('GET', $adminCover)->getStatusCode(), 'and to admins, on their own firewall');
        self::assertSame(401, $this->household->request('GET', $adminCover)->getStatusCode());

        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $packEntity = $entityManager->find(Pack::class, Uuid::fromString($pack));
        self::assertNotNull($packEntity);
        $source = $packEntity->getRecipes()[0]->getSource();
        $entityManager->persist(new ExtractionRun($packEntity->getHousehold(), $source, 'text', 'bedrock', 'claude', 1000, 100, 0.002, true, null, 900));
        $entityManager->persist(new ExtractionRun($packEntity->getHousehold(), $source, 'translate', 'bedrock', 'claude', 1000, 100, 0.001, true, null, 900));
        $entityManager->flush();

        $costs = $this->costsCall('GET', '/api/admin/costs');
        self::assertSame([0.003, 1], [$costs['total'], $costs['extractions']]);
        self::assertSame(['Cuchara de siempre', 0.002, 0.001], [$costs['packs'][0]['title'], $costs['packs'][0]['text'], $costs['packs'][0]['translation']]);
    }

    // —— Helpers ————————————————————————————————————————————————

    /**
     * @param array<string, mixed>|null $json
     *
     * @return array{id: string, status: string, title: string, recipeCount: int, households: int, changes: int, cover?: string|null, recipes: list<array{id: string, state: string}>, pending: array{inReview: int, planned: list<array{recipe: string, title: string, households: int}>}}
     */
    private function packCall(string $method, string $url, ?array $json = null): array
    {
        /** @var array{id: string, status: string, title: string, recipeCount: int, households: int, changes: int, cover?: string|null, recipes: list<array{id: string, state: string}>, pending: array{inReview: int, planned: list<array{recipe: string, title: string, households: int}>}} $pack */
        $pack = $this->call($method, $url, $json);

        return $pack;
    }

    /** @return list<array{households: int}> */
    private function packsCall(string $method, string $url): array
    {
        /** @var list<array{households: int}> $packs */
        $packs = $this->call($method, $url);

        return $packs;
    }

    /**
     * @param array<string, mixed>|null $json
     *
     * @return array{corrections: array<string, mixed>|null, recipe: array{title: string, servings: int, ingredients: list<mixed>}, packRecipe: array{id: string, state: string}}
     */
    private function recipeCall(string $method, string $url, ?array $json = null): array
    {
        /** @var array{corrections: array<string, mixed>|null, recipe: array{title: string, servings: int, ingredients: list<mixed>}, packRecipe: array{id: string, state: string}} $recipe */
        $recipe = $this->call($method, $url, $json);

        return $recipe;
    }

    /**
     * @param array<string, mixed> $json
     *
     * @return array{added: list<array{state: string}>, already: list<string>, invalid: list<string>}
     */
    private function linksCall(string $method, string $url, array $json): array
    {
        /** @var array{added: list<array{state: string}>, already: list<string>, invalid: list<string>} $links */
        $links = $this->call($method, $url, $json);

        return $links;
    }

    /** @return list<array{id: string, kind: string, text: string|null, recipe: array{title: string}, pack: array{title: string}, household: string, resolvedAt?: string|null}> */
    private function reportsCall(string $method, string $url): array
    {
        /** @var list<array{id: string, kind: string, text: string|null, recipe: array{title: string}, pack: array{title: string}, household: string, resolvedAt?: string|null}> $reports */
        $reports = $this->call($method, $url);

        return $reports;
    }

    /** @return array{resolvedAt: string|null} */
    private function reportCall(string $method, string $url): array
    {
        /** @var array{resolvedAt: string|null} $report */
        $report = $this->call($method, $url);

        return $report;
    }

    /** @return array{total: float, extractions: int, packs: list<array{title: string, text: float, translation: float}>} */
    private function costsCall(string $method, string $url): array
    {
        /** @var array{total: float, extractions: int, packs: list<array{title: string, text: float, translation: float}>} $costs */
        $costs = $this->call($method, $url);

        return $costs;
    }

    /** @return array{email: string, name: string} */
    private function meCall(string $method, string $url): array
    {
        /** @var array{email: string, name: string} $me */
        $me = $this->call($method, $url);

        return $me;
    }

    /** @return array{email: string, name: string} */
    private function signInAdmin(): array
    {
        self::assertSame(200, $this->admin->request('POST', '/api/admin/login', ['json' => ['email' => 'equipo@tabooki.xyz', 'password' => 'admin-password-123']])->getStatusCode());

        return $this->meCall('GET', '/api/admin/me');
    }

    /**
     * @param array<string, mixed>|null $json
     *
     * @return array<mixed>
     */
    private function call(string $method, string $url, ?array $json = null): array
    {
        $options = null === $json ? [] : ['json' => $json];
        if ('PATCH' === $method) {
            $options['headers'] = ['Content-Type' => 'application/merge-patch+json'];
        }
        $response = $this->admin->request($method, $url, $options);
        self::assertLessThan(300, $response->getStatusCode(), $method.' '.$url.': '.$response->getContent(false));

        return $response->toArray();
    }

    /** @return array{string, string} a published pack with one recipe, and that recipe */
    private function publishedPack(): array
    {
        $this->signInAdmin();
        $pack = $this->packCall('POST', '/api/admin/packs', ['title' => 'Cuchara de siempre', 'language' => 'es']);
        $this->linksCall('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/salmon']]);
        $recipe = $this->extracted('https://recetas.example/salmon', 'Salmón al horno');
        $packRecipe = $this->packCall('GET', '/api/admin/packs/'.$pack['id'])['recipes'][0]['id'];
        $this->packCall('POST', '/api/admin/pack-recipes/'.$packRecipe.'/ready');
        $this->packCall('POST', '/api/admin/packs/'.$pack['id'].'/publish');

        return [$pack['id'], $recipe];
    }

    /** As the worker would have left a pack link: extracted into a recipe. */
    private function extracted(string $url, string $title): string
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $packRecipe = array_values(array_filter(
            $entityManager->getRepository(PackRecipe::class)->findAll(),
            static fn (PackRecipe $r): bool => $r->getSource()->getUrl() === $url,
        ))[0];
        $source = $entityManager->find(Source::class, $packRecipe->getSource()->getId());
        self::assertNotNull($source);
        $recipe = new Recipe();
        $recipe->assignHousehold($source->getHousehold());
        $recipe->setSource($source);
        $recipe->setTitle($title);
        $ingredient = new RecipeIngredient();
        $ingredient->setRawText('1 cebolla');
        $ingredient->setCanonicalKey('onion');
        $recipe->setIngredients([$ingredient]);
        $source->setStatus(SourceStatus::Ready);
        $entityManager->persist($recipe);
        $entityManager->flush();
        $entityManager->refresh($source);

        return $recipe->getId()->toRfc4122();
    }

    /** @return list<string> */
    private function titles(): array
    {
        /** @var list<array{title: string}> $recipes */
        $recipes = $this->household->request('GET', '/api/recipes')->toArray();

        return array_column($recipes, 'title');
    }
}
