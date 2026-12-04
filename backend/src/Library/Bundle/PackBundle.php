<?php

declare(strict_types=1);

namespace App\Library\Bundle;

use App\Entity\Recipe;
use App\Enum\Aisle;
use App\Enum\Language;

/**
 * A recipe pack as one zip file, to move it between installs (written locally, imported in prod)
 * or keep a copy of it (docs/RECIPE-PACKS.md, "Pack bundles"):
 *
 *   pack.json          format, version, the pack's title, description, language and cover, and
 *                      its recipes' files in the pack's order
 *   cover.webp         (or .jpg, .png)
 *   recipes/01-….json  one per recipe: its link, its state and the recipe (BundleRecipe)
 *   recipes/01-….jpg   the link's thumbnail
 *   ingredients.json   what the pack's ingredients are (names, aisle, staple), by canonical key
 *
 * Reading never unpacks to disk: only the files pack.json names are read, from inside the zip,
 * within size limits. Anything else in the zip (a Finder's __MACOSX folder) is left alone, and a
 * zip of the folder (everything under one directory) reads the same.
 */
final readonly class PackBundle
{
    public const string FORMAT = 'tabooki-pack';
    public const int VERSION = 1;
    public const string EXTENSION = '.tabooki-pack.zip';

    public const int MAX_RECIPES = 500;
    private const int MAX_FILES = 2000;
    private const int MAX_JSON_BYTES = 2 * 1024 * 1024;
    private const int MAX_IMAGE_BYTES = 8 * 1024 * 1024;
    private const int MAX_TOTAL_BYTES = 200 * 1024 * 1024;
    public const array IMAGE_TYPES = [\IMAGETYPE_JPEG => 'jpg', \IMAGETYPE_PNG => 'png', \IMAGETYPE_WEBP => 'webp'];
    private const string RECIPE_FILE = '~^recipes/[A-Za-z0-9_-]{1,100}\.json$~';
    private const string IMAGE_FILE = '~^(cover|recipes/[A-Za-z0-9_-]{1,100})\.(jpg|jpeg|png|webp)$~';

    /**
     * @param array{contents: string, extension: string}|null                                    $cover
     * @param list<BundleRecipe>                                                                 $recipes     in the pack's order
     * @param array<string, array{nameEs: ?string, nameEn: ?string, aisle: Aisle, staple: bool}> $ingredients by canonical key
     */
    public function __construct(
        public string $title,
        public Language $language,
        public string $description = '',
        public ?array $cover = null,
        public array $recipes = [],
        public array $ingredients = [],
    ) {
    }

    /** @throws BundleException */
    public static function read(string $path): self
    {
        $zip = new \ZipArchive();
        if (true !== $zip->open($path, \ZipArchive::RDONLY)) {
            throw new BundleException('This isn\'t a zip file.');
        }
        try {
            return self::fromZip($zip);
        } finally {
            $zip->close();
        }
    }

    private static function fromZip(\ZipArchive $zip): self
    {
        if ($zip->numFiles > self::MAX_FILES) {
            throw new BundleException(\sprintf('The zip has %d files: a pack bundle has at most %d.', $zip->numFiles, self::MAX_FILES));
        }
        $total = 0;
        $prefix = null;
        for ($i = 0; $i < $zip->numFiles; ++$i) {
            $stat = $zip->statIndex($i);
            if (false === $stat) {
                continue;
            }
            $total += $stat['size'];
            if (null === $prefix && 1 === preg_match('~^([^/]+/)?pack\.json$~', $stat['name'], $m) && !str_starts_with($stat['name'], '__MACOSX')) {
                $prefix = $m[1] ?? '';
            }
        }
        if ($total > self::MAX_TOTAL_BYTES) {
            throw new BundleException('The zip unpacks to more than 200 MB.');
        }
        if (null === $prefix) {
            throw new BundleException('There is no pack.json in the zip: is it a pack bundle?');
        }

        $manifest = self::json($zip, $prefix, 'pack.json');
        if (self::FORMAT !== ($manifest['format'] ?? null)) {
            throw new BundleException('pack.json isn\'t a tabooki pack ("format" should be "tabooki-pack").');
        }
        $version = $manifest['version'] ?? null;
        if (!\is_int($version) || $version < 1) {
            throw new BundleException('pack.json has no format version.');
        }
        if ($version > self::VERSION) {
            throw new BundleException(\sprintf('The bundle was made by a newer tabooki (format %d; this one reads up to %d).', $version, self::VERSION));
        }

        $pack = \is_array($manifest['pack'] ?? null) ? $manifest['pack'] : [];
        $title = trim(self::string($pack, 'title') ?? '');
        if ('' === $title || mb_strlen($title) > 100) {
            throw new BundleException('pack.json: the pack needs a title of up to 100 characters.');
        }
        $language = Language::tryFrom(self::string($pack, 'language') ?? '') ?? throw new BundleException('pack.json: the language is "es" or "en".');
        $description = trim(self::string($pack, 'description') ?? '');
        if (mb_strlen($description) > 300) {
            throw new BundleException('pack.json: the description has more than 300 characters.');
        }
        $coverFile = self::string($pack, 'cover');
        $cover = null === $coverFile ? null : self::image($zip, $prefix, $coverFile);

        $files = $manifest['recipes'] ?? [];
        if (!\is_array($files) || !array_is_list($files)) {
            throw new BundleException('pack.json: "recipes" is the list of the recipes\' files.');
        }
        if (\count($files) > self::MAX_RECIPES) {
            throw new BundleException(\sprintf('The pack has %d recipes: a bundle has at most %d.', \count($files), self::MAX_RECIPES));
        }
        $recipes = [];
        foreach ($files as $file) {
            if (!\is_string($file) || 1 !== preg_match(self::RECIPE_FILE, $file)) {
                throw new BundleException(\sprintf('pack.json: "%s" isn\'t a recipe file (recipes/NAME.json).', \is_string($file) ? $file : json_encode($file)));
            }
            $recipes[] = self::recipe($zip, $prefix, $file);
        }

        $ingredients = [];
        if (false !== $zip->statName($prefix.'ingredients.json')) {
            foreach (self::json($zip, $prefix, 'ingredients.json') as $key => $ingredient) {
                $aisle = \is_array($ingredient) ? Aisle::tryFrom(self::string($ingredient, 'aisle') ?? '') : null;
                if (\is_string($key) && '' !== $key && \strlen($key) <= 80 && null !== $aisle) {
                    $ingredients[$key] = [
                        'nameEs' => self::string($ingredient, 'nameEs'),
                        'nameEn' => self::string($ingredient, 'nameEn'),
                        'aisle' => $aisle,
                        'staple' => true === ($ingredient['staple'] ?? false),
                    ];
                }
            }
        }

        return new self($title, $language, $description, $cover, $recipes, $ingredients);
    }

    private static function recipe(\ZipArchive $zip, string $prefix, string $file): BundleRecipe
    {
        $data = self::json($zip, $prefix, $file);
        $state = $data['state'] ?? null;
        if (!\in_array($state, [BundleRecipe::READY, BundleRecipe::REVIEW, BundleRecipe::LINK], true)) {
            throw new BundleException(\sprintf('%s: "state" is ready, review or link.', $file));
        }
        $source = \is_array($data['source'] ?? null) ? $data['source'] : [];
        $url = self::string($source, 'url');
        if (null === $url || '' === trim($url) || \strlen($url) > 2048) {
            throw new BundleException(\sprintf('%s: the recipe has no link (source.url).', $file));
        }
        $thumbnailFile = self::string($source, 'thumbnail');

        $fields = null;
        $translation = null;
        $factsEdited = [];
        $factsVersion = null;
        if (BundleRecipe::LINK !== $state) {
            $recipe = $data['recipe'] ?? null;
            if (!\is_array($recipe) || array_is_list($recipe)) {
                throw new BundleException(\sprintf('%s: a %s recipe needs its "recipe".', $file, $state));
            }
            /** @var array<string, mixed> $recipe */
            $fields = $recipe;
            $translation = \is_array($data['translation'] ?? null) ? $data['translation'] : null;
            $edited = $data['factsEdited'] ?? [];
            $factsEdited = \is_array($edited) ? array_values(array_intersect(Recipe::FACTS, array_filter($edited, \is_string(...)))) : [];
            $factsVersion = \is_int($data['factsVersion'] ?? null) ? $data['factsVersion'] : null;
        }
        $confidence = $data['confidence'] ?? null;

        return new BundleRecipe(
            file: $file,
            state: $state,
            url: trim($url),
            title: self::string($source, 'title'),
            author: self::string($source, 'author'),
            thumbnailUrl: self::string($source, 'thumbnailUrl'),
            thumbnail: null === $thumbnailFile ? null : self::image($zip, $prefix, $thumbnailFile),
            fields: $fields,
            translation: $translation,
            factsEdited: $factsEdited,
            factsVersion: $factsVersion,
            extractedBy: self::string($data, 'extractedBy'),
            confidence: \is_int($confidence) || \is_float($confidence) ? max(0.0, min(1.0, (float) $confidence)) : null,
        );
    }

    /** @return array<mixed> */
    private static function json(\ZipArchive $zip, string $prefix, string $file): array
    {
        $contents = self::contents($zip, $prefix, $file, self::MAX_JSON_BYTES);
        try {
            $data = json_decode($contents, true, 64, \JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new BundleException(\sprintf('%s isn\'t valid JSON: %s.', $file, $e->getMessage()));
        }
        if (!\is_array($data)) {
            throw new BundleException(\sprintf('%s should hold a JSON object.', $file));
        }

        return $data;
    }

    /** @return array{contents: string, extension: string} */
    private static function image(\ZipArchive $zip, string $prefix, string $file): array
    {
        if (1 !== preg_match(self::IMAGE_FILE, $file)) {
            throw new BundleException(\sprintf('"%s" isn\'t an image file of the bundle (cover.webp, recipes/NAME.jpg…).', $file));
        }
        $contents = self::contents($zip, $prefix, $file, self::MAX_IMAGE_BYTES);
        $info = @getimagesizefromstring($contents);
        $extension = false === $info ? null : (self::IMAGE_TYPES[$info[2]] ?? null);
        if (null === $extension) {
            throw new BundleException(\sprintf('%s isn\'t a JPEG, PNG or WebP image.', $file));
        }

        return ['contents' => $contents, 'extension' => $extension];
    }

    private static function contents(\ZipArchive $zip, string $prefix, string $file, int $maxBytes): string
    {
        $stat = $zip->statName($prefix.$file);
        if (false === $stat) {
            throw new BundleException(\sprintf('%s is missing from the zip.', $file));
        }
        if ($stat['size'] > $maxBytes) {
            throw new BundleException(\sprintf('%s is larger than %d MB.', $file, intdiv($maxBytes, 1024 * 1024)));
        }
        if (0 === $stat['size']) {
            return '';
        }
        // Exactly its size: ZipArchive allocates the whole length asked for, whatever the file holds.
        $contents = $zip->getFromName($prefix.$file, $stat['size']);
        if (false === $contents || \strlen($contents) !== $stat['size']) {
            throw new BundleException(\sprintf('%s can\'t be read from the zip.', $file));
        }

        return $contents;
    }

    /** @param array<mixed> $data */
    private static function string(array $data, string $key): ?string
    {
        $value = $data[$key] ?? null;

        return \is_string($value) ? $value : null;
    }
}
