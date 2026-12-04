<?php

declare(strict_types=1);

namespace App\Tests\Api;

use ApiPlatform\Test\ApiTestCase;
use ApiPlatform\Test\Client;
use App\Entity\Admin;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Entity\RecipeIngredient;
use App\Entity\Source;
use App\Entity\User;
use App\Enum\Course;
use App\Enum\FoodGroup;
use App\Enum\Heaviness;
use App\Enum\Language;
use App\Enum\SourceStatus;
use App\Library\Bundle\PackBundle;
use App\Media\MediaStorage;
use App\Message\AnnotateRecipe;
use App\Message\ExtractSource;
use App\Message\FetchSourceMetadata;
use App\Message\TranslateRecipe;
use App\Planning\RecipeFacts;
use App\Translation\RecipeText;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Messenger\Transport\InMemory\InMemoryTransport;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Uid\Uuid;

/** A pack as one zip file (docs/RECIPE-PACKS.md, "Pack bundles"): exported, imported as a new pack or into one. */
final class AdminPackBundlesTest extends ApiTestCase
{
    use SignsInUsers;

    private const string PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    protected static ?bool $alwaysBootKernel = false;

    private Client $admin;
    private Client $household;
    private User $ana;

    /** @var list<string> */
    private array $files = [];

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
        self::assertSame(200, $this->admin->request('POST', '/api/admin/login', ['json' => ['email' => 'equipo@tabooki.xyz', 'password' => 'admin-password-123']])->getStatusCode());
    }

    protected function tearDown(): void
    {
        foreach ($this->files as $file) {
            @unlink($file);
        }
        parent::tearDown();
    }

    public function testAnImportedPackKeepsTheWorkDoneOnIt(): void
    {
        $pack = $this->call('POST', '/api/admin/packs', ['title' => 'Cuchara de siempre', 'language' => 'es', 'description' => 'Legumbres y guisos.']);
        $this->upload('/api/admin/packs/'.$pack['id'].'/cover', $this->png(), 'cover.png');
        $this->call('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/salmon https://recetas.example/pasta https://recetas.example/roto']]);
        $salmon = $this->extracted('https://recetas.example/salmon', 'Salmón al horno', withThumbnail: true);
        $this->extracted('https://recetas.example/pasta', 'Pasta al limón');
        $this->failed('https://recetas.example/roto');
        $this->readyAndPublish($pack['id'], 0);

        $zip = $this->export($pack['id']);
        $names = [];
        for ($i = 0; $i < $zip->numFiles; ++$i) {
            $names[] = (string) $zip->getNameIndex($i);
        }
        sort($names);
        self::assertSame(['cover.png', 'ingredients.json', 'pack.json', 'recipes/01-salmon-al-horno.json', 'recipes/01-salmon-al-horno.png', 'recipes/02-pasta-al-limon.json', 'recipes/03-receta.json'], $names);
        /** @var array{state: string, factsVersion: int|null, translation: array{title: string}|null, recipe: array{title: string, heaviness: string}} $exported */
        $exported = json_decode((string) $zip->getFromName('recipes/01-salmon-al-horno.json'), true);
        self::assertSame(['ready', Recipe::FACTS_VERSION, 'Baked salmon', 'light'], [$exported['state'], $exported['factsVersion'], $exported['translation']['title'] ?? null, $exported['recipe']['heaviness']]);
        self::assertSame(['review', 'link'], [$this->state($zip, 'recipes/02-pasta-al-limon.json'), $this->state($zip, 'recipes/03-receta.json')]);
        $path = (string) $zip->filename;
        $zip->close();

        $this->transport()->reset();
        $result = $this->import('/api/admin/packs/import', $path);
        self::assertSame([2, 1, 0], [$result['added'], $result['extracting'], $result['retiring']]);
        self::assertCount(3, $result['inOtherPacks'], 'the original pack has the same links');
        $imported = $result['pack'];
        self::assertNotSame($pack['id'], $imported['id']);
        self::assertSame(['Cuchara de siempre', 'Legumbres y guisos.', 'draft'], [$imported['title'], $imported['description'], $imported['status']]);
        self::assertNotNull($imported['cover']);
        self::assertSame(['ready', 'review', 'extracting'], array_column($imported['recipes'], 'state'));

        $recipe = $this->packRecipes($imported['id'])[0]->recipe();
        self::assertNotNull($recipe);
        self::assertNotSame($salmon, $recipe->getId()->toRfc4122());
        self::assertSame(['Salmón al horno', 'Baked salmon', Heaviness::Light, [FoodGroup::Fish]], [$recipe->getTitle(), $recipe->getTranslation()?->title, $recipe->getHeaviness(), $recipe->getFoodGroups()]);
        self::assertTrue($recipe->factsAreCurrent(), 'the facts aren\'t read again');
        self::assertSame([], $recipe->getFactsEdited(), 'nor do they count as fixed by hand');
        self::assertFalse($recipe->getNeedsReview());
        self::assertNotNull($recipe->getSource()?->getThumbnailPath());

        $sent = array_map(static fn ($envelope): string => $envelope->getMessage()::class, $this->transport()->getSent());
        self::assertNotContains(TranslateRecipe::class, $sent);
        self::assertNotContains(AnnotateRecipe::class, $sent);
        self::assertNotContains(ExtractSource::class, $sent);
        self::assertSame(1, \count(array_keys($sent, FetchSourceMetadata::class, true)), 'only the bare link is fetched (and then extracted)');
    }

    public function testUpdatingAPackFromAFileWaitsForThePublish(): void
    {
        $pack = $this->call('POST', '/api/admin/packs', ['title' => 'Cenas rápidas', 'language' => 'es']);
        $this->call('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/salmon', 'https://recetas.example/lentejas']]);
        $this->extracted('https://recetas.example/salmon', 'Salmón al horno');
        $this->extracted('https://recetas.example/lentejas', 'Lentejas');
        $this->readyAndPublish($pack['id'], 0, 1);
        self::assertSame(204, $this->household->request('POST', '/api/packs/'.$pack['id'].'/subscription')->getStatusCode());

        $zip = $this->export($pack['id']);
        $same = $this->import('/api/admin/packs/'.$pack['id'].'/import', (string) $zip->filename);
        self::assertSame([2, 0, 0, 0], [$same['unchanged'], $same['corrected'], $same['retiring'], $same['pack']['changes']], 'its own export changes nothing');

        // The file, edited: a fixed title, the lentils gone, a new recipe.
        /** @var array{recipes: list<string>} $manifest */
        $manifest = json_decode((string) $zip->getFromName('pack.json'), true);
        /** @var array{recipe: array<string, mixed>, source: array<string, mixed>} $salmon */
        $salmon = json_decode((string) $zip->getFromName('recipes/01-salmon-al-horno.json'), true);
        $salmon['recipe']['title'] = 'Salmón al horno con patatas';
        $tortilla = $salmon;
        $tortilla['source'] = ['url' => 'https://recetas.example/tortilla', 'title' => 'Tortilla'];
        $tortilla['recipe']['title'] = 'Tortilla de patatas';
        $tortilla['translation'] = null;
        $manifest['recipes'] = ['recipes/01-salmon-al-horno.json', 'recipes/02-tortilla.json'];
        $zip->addFromString('recipes/01-salmon-al-horno.json', (string) json_encode($salmon));
        $zip->addFromString('recipes/02-tortilla.json', (string) json_encode($tortilla));
        $zip->addFromString('pack.json', (string) json_encode($manifest));
        $path = (string) $zip->filename;
        $zip->close();

        $result = $this->import('/api/admin/packs/'.$pack['id'].'/import', $path);
        self::assertSame([1, 1, 1], [$result['added'], $result['corrected'], $result['retiring']]);
        self::assertSame(['corrected', 'ready', 'retiring'], array_column($result['pack']['recipes'], 'state'));
        self::assertSame(['Lentejas', 'Salmón al horno'], $this->titles(), 'households see the pack as published');

        $this->call('POST', '/api/admin/packs/'.$pack['id'].'/publish');
        self::assertSame(['Salmón al horno con patatas', 'Tortilla de patatas'], $this->titles());
    }

    public function testALinkStoredDifferentlyIsStillTheSameRecipe(): void
    {
        $pack = $this->call('POST', '/api/admin/packs', ['title' => 'Cenas rápidas', 'language' => 'es']);
        $this->call('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://www.instagram.com/reel/Db8poQNIqIw/?cnvx=abc']]);
        $this->extracted('https://www.instagram.com/reel/Db8poQNIqIw/?cnvx=abc', 'Pasta de Boursin');
        $this->readyAndPublish($pack['id'], 0);
        // As saved by an older normalizer, or with a suffix: not what the link normalizes to today.
        self::getContainer()->get(EntityManagerInterface::class)->getConnection()->executeStatement(
            "UPDATE source SET normalized_url = normalized_url || '#old' WHERE id = :id",
            ['id' => $this->source('https://www.instagram.com/reel/Db8poQNIqIw/?cnvx=abc')->getId()->toRfc4122()],
        );

        $zip = $this->export($pack['id']);
        $result = $this->import('/api/admin/packs/'.$pack['id'].'/import', (string) $zip->filename);
        $zip->close();
        self::assertSame([0, 1, 0], [$result['added'], $result['unchanged'], $result['retiring']]);
        self::assertSame(['published'], array_column($result['pack']['recipes'], 'state'));
    }

    public function testABundleThatIsNotValidChangesNothing(): void
    {
        $pack = $this->call('POST', '/api/admin/packs', ['title' => 'Cenas rápidas', 'language' => 'es']);
        $this->call('POST', '/api/admin/packs/'.$pack['id'].'/links', ['urls' => ['https://recetas.example/salmon']]);
        $this->extracted('https://recetas.example/salmon', 'Salmón al horno');
        $zip = $this->export($pack['id']);
        $good = (string) $zip->getFromName('recipes/01-salmon-al-horno.json');

        /** @var array{recipe: array<string, mixed>} $broken */
        $broken = json_decode($good, true);
        $broken['recipe']['servings'] = 0;
        $zip->addFromString('recipes/01-salmon-al-horno.json', (string) json_encode($broken));
        $path = (string) $zip->filename;
        $zip->close();
        self::assertStringContainsString('recipes/01-salmon-al-horno.json: servings', $this->rejected('/api/admin/packs/import', $path));

        $outside = $this->zip(['pack.json' => json_encode(['format' => 'tabooki-pack', 'version' => 1, 'pack' => ['title' => 'Fuera', 'language' => 'es'], 'recipes' => ['../../etc/passwd.json']])]);
        self::assertStringContainsString('isn\'t a recipe file', $this->rejected('/api/admin/packs/import', $outside));
        $newer = $this->zip(['pack.json' => json_encode(['format' => 'tabooki-pack', 'version' => 99, 'pack' => ['title' => 'Futuro', 'language' => 'es'], 'recipes' => []])]);
        self::assertStringContainsString('newer tabooki', $this->rejected('/api/admin/packs/import', $newer));
        self::assertStringContainsString('no pack.json', $this->rejected('/api/admin/packs/'.$pack['id'].'/import', $this->zip(['hola.txt' => 'hola'])));

        $packs = $this->admin->request('GET', '/api/admin/packs')->toArray();
        self::assertSame(['Cenas rápidas'], array_column($packs, 'title'), 'no pack was made');
        self::assertSame(['review'], array_column($this->call('GET', '/api/admin/packs/'.$pack['id'])['recipes'], 'state'));
    }

    public function testABundleIsReadWithTheMemoryItsFilesTake(): void
    {
        $png = (string) base64_decode(self::PNG, true);
        $files = ['ingredients.json' => '{}'];
        $recipes = [];
        for ($i = 1; $i <= 40; ++$i) {
            $name = \sprintf('recipes/%02d-receta', $i);
            $files[$name.'.png'] = $png;
            $files[$name.'.json'] = json_encode(['state' => 'link', 'source' => ['url' => 'https://recetas.example/'.$i, 'thumbnail' => $name.'.png']]);
            $recipes[] = $name.'.json';
        }
        $files['pack.json'] = json_encode(['format' => 'tabooki-pack', 'version' => 1, 'pack' => ['title' => 'Con fotos', 'language' => 'es'], 'recipes' => $recipes]);
        $path = $this->zip($files);

        $before = memory_get_usage();
        $bundle = PackBundle::read($path);
        self::assertCount(40, $bundle->recipes);
        self::assertNotNull($bundle->recipes[39]->thumbnail);
        self::assertLessThan(16 * 1024 * 1024, memory_get_usage() - $before, 'not 8 MB set aside per image');
    }

    // —— Helpers ————————————————————————————————————————————————

    /** The exported bundle, open for reading and editing. */
    private function export(string $pack): \ZipArchive
    {
        $response = $this->admin->request('GET', '/api/admin/packs/'.$pack.'/export');
        self::assertSame(200, $response->getStatusCode());
        self::assertStringContainsString('.tabooki-pack.zip', $response->getHeaders()['content-disposition'][0] ?? '');
        $path = $this->temporary($response->getContent());
        $zip = new \ZipArchive();
        self::assertTrue($zip->open($path));

        return $zip;
    }

    private function state(\ZipArchive $zip, string $file): string
    {
        /** @var array{state: string} $recipe */
        $recipe = json_decode((string) $zip->getFromName($file), true);

        return $recipe['state'];
    }

    /** @return array{added: int, updated: int, corrected: int, retiring: int, unchanged: int, extracting: int, kept: int, inOtherPacks: list<array{url: string, pack: string}>, pack: array{id: string, title: string, description: string, status: string, cover: string|null, changes: int, recipes: list<array{state: string}>}} */
    private function import(string $url, string $path): array
    {
        $response = $this->upload($url, $path, 'pack.tabooki-pack.zip');
        self::assertSame(200, $response->getStatusCode(), $response->getContent(false));
        /** @var array{added: int, updated: int, corrected: int, retiring: int, unchanged: int, extracting: int, kept: int, inOtherPacks: list<array{url: string, pack: string}>, pack: array{id: string, title: string, description: string, status: string, cover: string|null, changes: int, recipes: list<array{state: string}>}} $result */
        $result = $response->toArray();

        return $result;
    }

    /** The 422's message. */
    private function rejected(string $url, string $path): string
    {
        $response = $this->upload($url, $path, 'pack.tabooki-pack.zip');
        self::assertSame(422, $response->getStatusCode(), $response->getContent(false));
        /** @var array{detail: string} $body */
        $body = $response->toArray(false);

        return $body['detail'];
    }

    private function upload(string $url, string $path, string $name): \Symfony\Contracts\HttpClient\ResponseInterface
    {
        return $this->admin->request('POST', $url, [
            'headers' => ['Content-Type' => 'multipart/form-data'],
            'extra' => ['files' => ['file' => new UploadedFile($path, $name, null, null, true)]],
        ]);
    }

    /** @param array<string, string|false> $files */
    private function zip(array $files): string
    {
        $path = $this->temporary('');
        $zip = new \ZipArchive();
        self::assertTrue($zip->open($path, \ZipArchive::OVERWRITE));
        foreach ($files as $name => $contents) {
            $zip->addFromString($name, (string) $contents);
        }
        $zip->close();

        return $path;
    }

    private function png(): string
    {
        return $this->temporary((string) base64_decode(self::PNG, true));
    }

    private function temporary(string $contents): string
    {
        $path = tempnam(sys_get_temp_dir(), 'bundle-test');
        \assert(\is_string($path));
        file_put_contents($path, $contents);
        $this->files[] = $path;

        return $path;
    }

    /** Marks the pack's recipes at these positions ready, and publishes. */
    private function readyAndPublish(string $pack, int ...$positions): void
    {
        $recipes = $this->call('GET', '/api/admin/packs/'.$pack)['recipes'];
        foreach ($positions as $position) {
            $this->call('POST', '/api/admin/pack-recipes/'.$recipes[$position]['id'].'/ready');
        }
        $this->call('POST', '/api/admin/packs/'.$pack.'/publish');
    }

    /** @return list<PackRecipe> */
    private function packRecipes(string $pack): array
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $entityManager->clear();
        $found = $entityManager->find(Pack::class, Uuid::fromString($pack));
        self::assertNotNull($found);

        return $found->getRecipes();
    }

    /** As the worker would have left a pack link: extracted, translated and read. */
    private function extracted(string $url, string $title, bool $withThumbnail = false): string
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $source = $this->source($url);
        $recipe = new Recipe();
        $recipe->assignHousehold($source->getHousehold());
        $recipe->setSource($source);
        $recipe->setTitle($title);
        $ingredient = new RecipeIngredient();
        $ingredient->setRawText('1 cebolla');
        $ingredient->setCanonicalKey('onion');
        $recipe->setIngredients([$ingredient]);
        $recipe->markExtracted('claude-test', 0.9, true);
        $recipe->applyFacts(new RecipeFacts(Heaviness::Light, 0, [FoodGroup::Fish], [], [], Course::Complete), $recipe->factsFingerprint());
        $recipe->restoreTranslation(new RecipeText(Language::En, 'Baked salmon', [], [], null, [['rawText' => '1 onion', 'name' => null, 'prep' => null, 'groupName' => null]]));
        $source->setStatus(SourceStatus::Ready);
        if ($withThumbnail) {
            $path = $source->getHousehold()->getId()->toRfc4122().'/thumbnails/'.$source->getId()->toRfc4122().'.png';
            self::getContainer()->get(MediaStorage::class)->write($path, (string) base64_decode(self::PNG, true));
            $source->setThumbnailPath($path);
        }
        $entityManager->persist($recipe);
        $entityManager->flush();
        $entityManager->refresh($source);

        return $recipe->getId()->toRfc4122();
    }

    private function failed(string $url): void
    {
        $this->source($url)->setStatus(SourceStatus::Failed, 'No recipe in it.');
        self::getContainer()->get(EntityManagerInterface::class)->flush();
    }

    private function source(string $url): Source
    {
        $entityManager = self::getContainer()->get(EntityManagerInterface::class);
        $packRecipe = array_values(array_filter(
            $entityManager->getRepository(PackRecipe::class)->findAll(),
            static fn (PackRecipe $r): bool => $r->getSource()->getUrl() === $url,
        ))[0];
        $source = $entityManager->find(Source::class, $packRecipe->getSource()->getId());
        self::assertNotNull($source);

        return $source;
    }

    /**
     * @param array<string, mixed>|null $json
     *
     * @return array{id: string, title: string, changes: int, recipes: list<array{id: string, state: string}>}
     */
    private function call(string $method, string $url, ?array $json = null): array
    {
        $response = $this->admin->request($method, $url, null === $json ? [] : ['json' => $json]);
        self::assertLessThan(300, $response->getStatusCode(), $method.' '.$url.': '.$response->getContent(false));
        /** @var array{id: string, title: string, changes: int, recipes: list<array{id: string, state: string}>} $data */
        $data = $response->toArray();

        return $data;
    }

    /** @return list<string> */
    private function titles(): array
    {
        /** @var list<array{title: string}> $recipes */
        $recipes = $this->household->request('GET', '/api/recipes')->toArray();
        $titles = array_column($recipes, 'title');
        sort($titles);

        return $titles;
    }

    private function transport(): InMemoryTransport
    {
        $transport = self::getContainer()->get('messenger.transport.async');
        self::assertInstanceOf(InMemoryTransport::class, $transport);

        return $transport;
    }
}
