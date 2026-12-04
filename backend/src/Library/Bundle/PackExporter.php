<?php

declare(strict_types=1);

namespace App\Library\Bundle;

use App\Entity\Ingredient;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Library\RecipeFields;
use App\Media\MediaStorage;
use App\Translation\RecipeText;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\String\Slugger\AsciiSlugger;

/**
 * Writes a pack as a bundle (PackBundle), as the back office sees it now: every recipe that stays
 * in the pack, published ones with the fixes waiting for the next publish. Retired recipes, and
 * those retiring, are left out. So are ids, what households made of the recipes, costs and the
 * pages the recipes were read from: importing makes its own.
 */
final readonly class PackExporter
{
    private const int JSON = \JSON_PRETTY_PRINT | \JSON_UNESCAPED_UNICODE | \JSON_UNESCAPED_SLASHES | \JSON_PRESERVE_ZERO_FRACTION | \JSON_THROW_ON_ERROR;

    public function __construct(
        private RecipeFields $fields,
        private MediaStorage $media,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** The bundle's file name: the pack's title, as a slug. */
    public static function fileName(Pack $pack): string
    {
        $slug = (new AsciiSlugger())->slug($pack->getTitle())->lower()->toString();

        return ('' === $slug ? 'pack' : mb_substr($slug, 0, 80)).PackBundle::EXTENSION;
    }

    /** Writes the bundle to a temporary file and returns its path (the caller deletes it). */
    public function export(Pack $pack): string
    {
        $path = tempnam(sys_get_temp_dir(), 'pack-');
        if (false === $path) {
            throw new \RuntimeException('No temporary file for the bundle.');
        }
        $zip = new \ZipArchive();
        if (true !== $zip->open($path, \ZipArchive::OVERWRITE)) {
            throw new \RuntimeException('The bundle can\'t be written.');
        }

        $cover = $this->stored($pack->getCoverPath());
        if (null !== $cover) {
            $zip->addFromString('cover.'.$cover['extension'], $cover['contents']);
        }
        $files = [];
        $keys = [];
        $slugger = new AsciiSlugger();
        foreach (array_values(array_filter($pack->getRecipes(), static fn (PackRecipe $r): bool => !\in_array($r->state(), ['retired', 'retiring'], true))) as $i => $packRecipe) {
            $recipe = $packRecipe->recipe();
            $source = $packRecipe->getSource();
            $name = $slugger->slug($recipe?->getTitle() ?? $source->getTitle() ?? 'receta')->lower()->truncate(60, '', false)->toString();
            $base = \sprintf('recipes/%02d-%s', $i + 1, '' === $name ? 'receta' : $name);

            $thumbnail = $this->stored($source->getThumbnailPath());
            if (null !== $thumbnail) {
                $zip->addFromString($base.'.'.$thumbnail['extension'], $thumbnail['contents']);
            }
            $data = [
                'state' => self::state($packRecipe),
                'source' => [
                    'url' => $source->getUrl(),
                    'title' => $source->getTitle(),
                    'author' => $source->getAuthor(),
                    'thumbnailUrl' => $source->getThumbnailUrl(),
                    'thumbnail' => null === $thumbnail ? null : $base.'.'.$thumbnail['extension'],
                ],
            ];
            if (null !== $recipe && BundleRecipe::LINK !== $data['state']) {
                $data += $this->recipe($recipe, $packRecipe->getCorrections());
                foreach ($recipe->getIngredients() as $line) {
                    if (null !== $line->getCanonicalKey()) {
                        $keys[$line->getCanonicalKey()] = true;
                    }
                }
            }
            $zip->addFromString($base.'.json', json_encode($data, self::JSON)."\n");
            $files[] = $base.'.json';
        }

        $zip->addFromString('ingredients.json', json_encode((object) $this->ingredients($pack, array_keys($keys)), self::JSON)."\n");
        $zip->addFromString('pack.json', json_encode([
            'format' => PackBundle::FORMAT,
            'version' => PackBundle::VERSION,
            'exportedAt' => new \DateTimeImmutable()->format(\DATE_ATOM),
            'pack' => [
                'title' => $pack->getTitle(),
                'description' => $pack->getDescription(),
                'language' => $pack->getLanguage()->value,
                'cover' => null === $cover ? null : 'cover.'.$cover['extension'],
            ],
            'recipes' => $files,
        ], self::JSON)."\n");
        $zip->close();

        return $path;
    }

    /** What importing it gives: checked ones are ready, extracted ones wait for a look, the rest are links. */
    private static function state(PackRecipe $packRecipe): string
    {
        return match ($packRecipe->state()) {
            'ready', 'published', 'corrected' => BundleRecipe::READY,
            'review' => BundleRecipe::REVIEW,
            default => BundleRecipe::LINK,
        };
    }

    /**
     * The recipe with its fixes waiting, its translation and facts while they still fit that text.
     *
     * @param array<string, mixed>|null $corrections
     *
     * @return array<string, mixed>
     */
    private function recipe(Recipe $recipe, ?array $corrections): array
    {
        $fields = $this->fields->read($recipe);
        $translation = $recipe->getTranslation();
        $factsRead = $recipe->factsAreCurrent();
        $factsEdited = $recipe->getFactsEdited();
        if (null !== $corrections && [] !== $corrections) {
            $corrected = $this->fields->preview($recipe, $corrections);
            $fields = $this->fields->read($corrected);
            if (!RecipeText::of($corrected)->equals(RecipeText::of($recipe))) {
                $translation = null;
            }
            $factsRead = $factsRead && $corrected->factsFingerprint() === $recipe->factsFingerprint();
            $factsEdited = array_values(array_unique([...$factsEdited, ...array_intersect(Recipe::FACTS, array_keys($corrections))]));
        }

        return [
            'recipe' => $fields,
            'translation' => $translation?->toArray(),
            'factsEdited' => $factsEdited,
            // The facts were read from this text by this version of the model's questions.
            'factsVersion' => $factsRead ? Recipe::FACTS_VERSION : null,
            'extractedBy' => $recipe->getExtractedBy(),
            'confidence' => $recipe->getConfidence(),
        ];
    }

    /**
     * @param list<string> $keys
     *
     * @return array<string, array{nameEs: ?string, nameEn: ?string, aisle: string, staple: bool}>
     */
    private function ingredients(Pack $pack, array $keys): array
    {
        if ([] === $keys) {
            return [];
        }
        $ingredients = [];
        /** @var list<Ingredient> $found */
        $found = $this->entityManager->getRepository(Ingredient::class)->findBy(['household' => $pack->getHousehold(), 'canonicalKey' => $keys], ['canonicalKey' => 'ASC']);
        foreach ($found as $ingredient) {
            if ($ingredient->isClassified() || $ingredient->isEdited()) {
                $ingredients[$ingredient->getCanonicalKey()] = [
                    'nameEs' => $ingredient->getNameEs(),
                    'nameEn' => $ingredient->getNameEn(),
                    'aisle' => $ingredient->getAisle()->value,
                    'staple' => $ingredient->isStaple(),
                ];
            }
        }

        return $ingredients;
    }

    /** @return array{contents: string, extension: string}|null */
    private function stored(?string $path): ?array
    {
        if (null === $path || !$this->media->exists($path)) {
            return null;
        }
        $contents = (string) file_get_contents($this->media->absolutePath($path));
        $info = @getimagesizefromstring($contents);
        $extension = false === $info ? null : (PackBundle::IMAGE_TYPES[$info[2]] ?? null);

        return null === $extension ? null : ['contents' => $contents, 'extension' => $extension];
    }
}
