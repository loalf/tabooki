<?php

declare(strict_types=1);

namespace App\Library\Bundle;

use ApiPlatform\Validator\Exception\ValidationException;
use App\Entity\Ingredient;
use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Entity\Recipe;
use App\Entity\Source;
use App\Enum\PackRecipeStatus;
use App\Enum\PackStatus;
use App\Enum\SourceStatus;
use App\Library\PackAuthoring;
use App\Library\RecipeChanges;
use App\Library\RecipeFields;
use App\Library\UrlNormalizer;
use App\Media\MediaStorage;
use App\Translation\RecipeText;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Brings a bundle (PackBundle) into a new pack, or into one that exists. Nothing reaches
 * households: what changes waits for the next publish, as if an admin had done it by hand.
 *
 * Recipes are matched by their link. Their translation and facts come with them while they fit
 * the text, so nothing is extracted, translated or read again; only a bundle's bare links are
 * extracted. Into an existing pack:
 *  - a new link is added, ready or waiting for a look, as the bundle had it;
 *  - an unpublished recipe is replaced with the bundle's;
 *  - a published one that differs gets the difference as fixes for the next publish;
 *  - a published one the bundle doesn't have retires with the next publish;
 *  - an unpublished one the bundle doesn't have stays (delete it by hand if it should go).
 * "Descartar cambios" undoes all but the replaced drafts.
 *
 * Every recipe is checked before anything is written: one that isn't valid rejects the bundle.
 */
final readonly class PackImporter
{
    private const int JSON = \JSON_PRESERVE_ZERO_FRACTION | \JSON_UNESCAPED_UNICODE | \JSON_THROW_ON_ERROR;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private PackAuthoring $authoring,
        private RecipeFields $fields,
        private RecipeChanges $changes,
        private UrlNormalizer $urls,
        private MediaStorage $media,
    ) {
    }

    /** @throws BundleException */
    public function import(PackBundle $bundle): ImportResult
    {
        [$items, $skipped] = $this->check($bundle);
        $pack = $this->authoring->create($bundle->title, $bundle->language, $bundle->description);

        return $this->sync($pack, $bundle, $items, $skipped);
    }

    /** @throws BundleException */
    public function update(Pack $pack, PackBundle $bundle): ImportResult
    {
        if (PackStatus::Retired === $pack->getStatus()) {
            throw new BundleException('This pack is retired: import the file as a new pack.');
        }
        [$items, $skipped] = $this->check($bundle);
        $pack->setTitle($bundle->title);
        $pack->setDescription($bundle->description);
        $pack->setLanguage($bundle->language);

        return $this->sync($pack, $bundle, $items, $skipped);
    }

    /**
     * Every recipe valid, every link a web link, each once.
     *
     * @return array{array<string, BundleRecipe>, list<array{url: string, reason: string}>} by normalized link
     */
    private function check(PackBundle $bundle): array
    {
        $items = [];
        $skipped = [];
        foreach ($bundle->recipes as $item) {
            try {
                $normalized = $this->urls->normalize($this->urls->withScheme($item->url));
            } catch (\InvalidArgumentException) {
                throw new BundleException(\sprintf('%s: "%s" isn\'t a web link.', $item->file, $item->url));
            }
            if (isset($items[$normalized])) {
                $skipped[] = ['url' => $item->url, 'reason' => 'The file has this link twice.'];
                continue;
            }
            if (null !== $item->fields) {
                try {
                    $this->fields->canonical($item->fields);
                } catch (ValidationException $e) {
                    throw new BundleException(\sprintf('%s: %s', $item->file, $e->getMessage()));
                } catch (\Throwable $e) {
                    // The serializer's own (a value of the wrong type, an unknown enum case).
                    throw new BundleException(\sprintf('%s: the recipe can\'t be read (%s).', $item->file, $e->getMessage()));
                }
            }
            $items[$normalized] = $item;
        }

        return [$items, $skipped];
    }

    /**
     * @param array<string, BundleRecipe>              $items
     * @param list<array{url: string, reason: string}> $skipped
     */
    private function sync(Pack $pack, PackBundle $bundle, array $items, array $skipped): ImportResult
    {
        $result = new ImportResult($pack);
        $result->skipped = $skipped;
        if (null !== $bundle->cover) {
            $this->authoring->setCover($pack, $bundle->cover['contents'], $bundle->cover['extension']);
        }

        // By the link as stored, and as it normalizes today (a stored one may predate a change to
        // UrlNormalizer, or carry a suffix): the same recipe must never come in twice.
        $existing = [];
        $byLink = [];
        foreach ($pack->getRecipes() as $i => $packRecipe) {
            $existing[$i] = $packRecipe;
            $source = $packRecipe->getSource();
            $byLink[$source->getNormalizedUrl()] ??= $i;
            try {
                $byLink[$this->urls->normalize($this->urls->withScheme($source->getUrl()))] ??= $i;
            } catch (\InvalidArgumentException) {
            }
        }
        /** @var list<Recipe> $written */
        $written = [];
        $position = 0;
        foreach ($items as $normalized => $item) {
            $index = $byLink[$normalized] ?? null;
            $packRecipe = null === $index ? null : ($existing[$index] ?? null);
            if (null !== $index) {
                unset($existing[$index]);
            }
            if (null === $packRecipe) {
                if (!$item->hasRecipe()) {
                    foreach ($this->authoring->addLinks($pack, [$item->url])['added'] as $added) {
                        $added->setPosition($position);
                    }
                    ++$result->extracting;
                } else {
                    $packRecipe = $this->create($pack, $item, $normalized);
                    $packRecipe->setPosition($position);
                    $written[] = $this->write($packRecipe, $item);
                    ++$result->added;
                }
                ++$position;
                continue;
            }

            $packRecipe->setPosition($position++);
            $state = $packRecipe->state();
            if ('retired' === $state) {
                $result->skipped[] = ['url' => $item->url, 'reason' => 'It was retired from this pack: add it again by hand if it should come back.'];
            } elseif (!$item->hasRecipe() || 'extracting' === $state) {
                if ($packRecipe->isPublished()) {
                    $packRecipe->retireOnPublish(false);
                }
                ++$result->unchanged;
            } elseif ($packRecipe->isPublished()) {
                $this->correct($packRecipe, $item) ? ++$result->corrected : ++$result->unchanged;
            } else {
                $this->thumbnail($packRecipe->getSource(), $item);
                $written[] = $this->write($packRecipe, $item);
                ++$result->updated;
            }
        }
        // Then those the file doesn't have, in their order; retired ones last.
        $retired = [];
        foreach ($existing as $packRecipe) {
            if (PackRecipeStatus::Retired === $packRecipe->getStatus()) {
                $retired[] = $packRecipe;
                continue;
            }
            if ($packRecipe->isPublished()) {
                $packRecipe->retireOnPublish();
                ++$result->retiring;
            } else {
                ++$result->kept;
            }
            $packRecipe->setPosition($position++);
        }
        foreach ($retired as $packRecipe) {
            $packRecipe->setPosition($position++);
        }
        $this->entityManager->flush();

        foreach ($written as $recipe) {
            $this->changes->saved($recipe);
        }
        $this->classify($pack, $bundle->ingredients);
        $result->inOtherPacks = $this->inOtherPacks($pack, array_keys($items), array_values(array_map(fn (BundleRecipe $item): string => $this->urls->withScheme($item->url), $items)));

        return $result;
    }

    /** The link in the pack's household, as if its preview had been fetched already. */
    private function create(Pack $pack, BundleRecipe $item, string $normalized): PackRecipe
    {
        $url = $this->urls->withScheme($item->url);
        $source = new Source($pack->getHousehold(), $url, $normalized, $this->urls->detectPlatform($url));
        $source->setTitle(null === $item->title ? null : mb_substr($item->title, 0, 200));
        $source->setAuthor(null === $item->author ? null : mb_substr($item->author, 0, 200));
        $source->setThumbnailUrl(null !== $item->thumbnailUrl && \strlen($item->thumbnailUrl) <= 2048 ? $item->thumbnailUrl : null);
        $source->markMetadataFetched();
        $this->entityManager->persist($source);
        $this->thumbnail($source, $item);
        $packRecipe = new PackRecipe($pack, $source);
        $this->entityManager->persist($packRecipe);

        return $packRecipe;
    }

    /** The bundle's recipe, written onto the pack recipe's (made now if it has none yet). */
    private function write(PackRecipe $packRecipe, BundleRecipe $item): Recipe
    {
        \assert(null !== $item->fields);
        $source = $packRecipe->getSource();
        $recipe = $packRecipe->recipe();
        if (null === $recipe) {
            $recipe = new Recipe();
            $recipe->assignHousehold($source->getHousehold());
            $recipe->setSource($source);
            $source->getRecipes()->add($recipe);
            $this->entityManager->persist($recipe);
        }
        $this->fields->apply($recipe, RecipeFields::editable($item->fields));
        $recipe->restoreFacts($item->factsEdited, Recipe::FACTS_VERSION === $item->factsVersion);
        $translation = null === $item->translation ? null : RecipeText::fromArray($item->translation);
        if (null !== $translation) {
            $recipe->restoreTranslation($translation);
        }
        $review = BundleRecipe::REVIEW === $item->state;
        if (null !== $item->extractedBy) {
            $recipe->markExtracted(mb_substr($item->extractedBy, 0, 120), $item->confidence ?? 1.0, $review);
        } else {
            $recipe->setNeedsReview($review);
        }
        $source->setStatus($review ? SourceStatus::NeedsReview : SourceStatus::Ready);

        $packRecipe->discardChanges();
        if (!$review) {
            $packRecipe->markReady();
        }

        return $recipe;
    }

    /** What differs from the published recipe waits as fixes (those waiting before are replaced). */
    private function correct(PackRecipe $packRecipe, BundleRecipe $item): bool
    {
        $recipe = $packRecipe->recipe();
        \assert(null !== $recipe && null !== $item->fields);
        $packRecipe->discardCorrections();
        $packRecipe->retireOnPublish(false);
        $current = $this->fields->read($recipe);
        $changed = [];
        foreach ($this->fields->canonical($item->fields) as $field => $value) {
            if (!\array_key_exists($field, $current) || json_encode($current[$field], self::JSON) !== json_encode($value, self::JSON)) {
                $changed[$field] = $value;
            }
        }
        if ([] === $changed) {
            return false;
        }
        $packRecipe->correct($changed);

        return true;
    }

    private function thumbnail(Source $source, BundleRecipe $item): void
    {
        if (null === $item->thumbnail) {
            return;
        }
        $contents = $item->thumbnail['contents'];
        $path = \sprintf(
            '%s/thumbnails/%s-%s.%s',
            $source->getHousehold()->getId()->toRfc4122(),
            $source->getId()->toRfc4122(),
            substr(hash('xxh3', $contents), 0, 12),
            $item->thumbnail['extension'],
        );
        $previous = $source->getThumbnailPath();
        $this->media->write($path, $contents);
        $source->setThumbnailPath($path);
        if (null !== $previous && $previous !== $path && $this->media->exists($previous)) {
            $this->media->delete($previous);
        }
    }

    /**
     * The pack's ingredients as the bundle says they are: the text model needn't sort them again.
     *
     * @param array<string, array{nameEs: ?string, nameEn: ?string, aisle: \App\Enum\Aisle, staple: bool}> $ingredients
     */
    private function classify(Pack $pack, array $ingredients): void
    {
        if ([] === $ingredients) {
            return;
        }
        /** @var list<Ingredient> $found */
        $found = $this->entityManager->getRepository(Ingredient::class)->findBy(['household' => $pack->getHousehold(), 'canonicalKey' => array_keys($ingredients)]);
        foreach ($found as $ingredient) {
            $known = $ingredients[$ingredient->getCanonicalKey()];
            if (!$ingredient->isClassified()) {
                $ingredient->classify($known['nameEs'], $known['nameEn'], $known['aisle'], $known['staple']);
            }
        }
        $this->entityManager->flush();
    }

    /**
     * @param list<string> $normalizedUrls
     * @param list<string> $urls           as they were saved
     *
     * @return list<array{url: string, pack: string}>
     */
    private function inOtherPacks(Pack $pack, array $normalizedUrls, array $urls): array
    {
        if ([] === $normalizedUrls) {
            return [];
        }
        /** @var list<array{url: string, pack: string}> $rows */
        $rows = $this->entityManager->createQueryBuilder()
            ->select('s.url AS url', 'p.title AS pack')
            ->from(PackRecipe::class, 'r')->join('r.source', 's')->join('r.pack', 'p')
            ->where('s.normalizedUrl IN (:normalized) OR s.url IN (:urls)')->andWhere('p.id <> :pack')
            ->andWhere('r.status <> :retired')->andWhere('p.status <> :packRetired')
            ->setParameter('normalized', $normalizedUrls)
            ->setParameter('urls', $urls)
            ->setParameter('pack', $pack->getId(), 'uuid')
            ->setParameter('retired', PackRecipeStatus::Retired->value)
            ->setParameter('packRetired', PackStatus::Retired->value)
            ->orderBy('p.title')->addOrderBy('s.url')
            ->getQuery()->getArrayResult();

        return $rows;
    }
}
