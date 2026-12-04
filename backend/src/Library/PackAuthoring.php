<?php

declare(strict_types=1);

namespace App\Library;

use App\Entity\Pack;
use App\Entity\PackRecipe;
use App\Enum\Language;
use App\Media\MediaStorage;
use Doctrine\ORM\EntityManagerInterface;

/**
 * Writing a recipe pack (for the back office, and the console until it exists): its links go
 * through the same extraction as any household's, in the pack's own household; each recipe is
 * then checked and marked ready, and publishing sends what is ready to the households that have
 * the pack (Packs::publish()).
 */
final readonly class PackAuthoring
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private LinkSaver $links,
        private Packs $packs,
        private MediaStorage $media,
    ) {
    }

    public function create(string $title, Language $language, string $description = ''): Pack
    {
        $pack = new Pack(trim($title), $language);
        $pack->setDescription($description);
        $next = $this->entityManager->getConnection()->fetchOne('SELECT COALESCE(MAX(position) + 1, 0) FROM pack');
        $pack->setPosition(is_numeric($next) ? (int) $next : 0);
        $this->entityManager->persist($pack);
        $this->entityManager->flush();

        return $pack;
    }

    /** A new cover (an image already checked to be JPEG, PNG or WebP); the old one's file goes. */
    public function setCover(Pack $pack, string $contents, string $extension): void
    {
        $path = \sprintf('%s/cover-%s.%s', $pack->getHousehold()->getId()->toRfc4122(), substr(hash('sha256', $contents), 0, 16), $extension);
        $this->media->write($path, $contents);
        $previous = $pack->getCoverPath();
        $pack->setCoverPath($path);
        $this->entityManager->flush();
        if (null !== $previous && $previous !== $path) {
            $this->media->delete($previous);
        }
    }

    /**
     * Saves the links in the pack (and queues their extraction). A link the pack already has is
     * left as it is.
     *
     * @param list<string> $urls
     *
     * @return array{added: list<PackRecipe>, already: list<string>, invalid: list<string>}
     */
    public function addLinks(Pack $pack, array $urls): array
    {
        $result = ['added' => [], 'already' => [], 'invalid' => []];
        foreach ($urls as $url) {
            $url = trim($url);
            if ('' === $url) {
                continue;
            }
            try {
                [$source, $saved] = $this->links->saveFor($pack->getHousehold(), null, $url);
            } catch (\InvalidArgumentException) {
                $result['invalid'][] = $url;
                continue;
            }
            if (!$saved) {
                $result['already'][] = $url;
                continue;
            }
            $packRecipe = new PackRecipe($pack, $source);
            $this->entityManager->persist($packRecipe);
            $result['added'][] = $packRecipe;
        }
        $this->entityManager->flush();

        return $result;
    }

    /** Checked by an admin: the next publish sends it. */
    public function markReady(PackRecipe $packRecipe): void
    {
        $packRecipe->markReady();
        $packRecipe->recipe()?->setNeedsReview(false);
        $this->entityManager->flush();
    }

    /**
     * Extracted drafts checked at once: all of them, or those of $ids (pack recipe ids). Recipes not
     * waiting for review are left as they are.
     *
     * @param list<string>|null $ids
     *
     * @return int how many extracted drafts are now ready
     */
    public function markAllReady(Pack $pack, ?array $ids = null): int
    {
        $ready = 0;
        foreach ($pack->getRecipes() as $packRecipe) {
            if ('review' === $packRecipe->state() && (null === $ids || \in_array($packRecipe->getId()->toRfc4122(), $ids, true))) {
                $packRecipe->markReady();
                $packRecipe->recipe()?->setNeedsReview(false);
                ++$ready;
            }
        }
        $this->entityManager->flush();

        return $ready;
    }

    /** It leaves the households' libraries (and menus from today on) with the next publish. */
    public function retireOnPublish(PackRecipe $packRecipe): void
    {
        $packRecipe->retireOnPublish();
        $this->entityManager->flush();
    }

    /** The whole pack leaves every library, and menus from today on. */
    public function retire(Pack $pack): void
    {
        $this->packs->retire($pack);
    }

    /** @return array{added: int, corrected: int, retired: int} */
    public function publish(Pack $pack): array
    {
        return $this->packs->publish($pack);
    }
}
