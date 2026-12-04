<?php

declare(strict_types=1);

namespace App\Library;

use App\Entity\Household;
use App\Entity\Source;
use App\Entity\User;
use App\Message\FetchSourceMetadata;
use App\Repository\SourceRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Messenger\MessageBusInterface;

/** Saves a link to a household's library, whichever way it arrives (the web app, the phone app, a pack). */
final readonly class LinkSaver
{
    public function __construct(
        private UrlNormalizer $urls,
        private SourceRepository $sources,
        private EntityManagerInterface $entityManager,
        private MessageBusInterface $bus,
        private Packs $packs,
    ) {
    }

    /**
     * Normalizes the link, returns the saved one if the household has it already, and otherwise
     * saves it and queues its preview (which then queues the extraction).
     *
     * @return array{Source, bool} the source, and whether it was saved now
     *
     * @throws \InvalidArgumentException when it isn't a web link
     * @throws LinkInPack                when one of the household's packs already gave it that recipe
     */
    public function save(User $user, string $url): array
    {
        return $this->saveFor($user->getHousehold(), $user, $url);
    }

    /** @return array{Source, bool} */
    public function saveFor(Household $household, ?User $by, string $url): array
    {
        $url = $this->urls->withScheme($url);
        $normalizedUrl = $this->urls->normalize($url);
        $existing = $this->sources->findOneBy(['household' => $household, 'normalizedUrl' => $normalizedUrl]);
        if (null !== $existing) {
            return [$existing, false];
        }
        $inPack = $household->isPack() ? null : $this->packs->fromSameLink($household, $normalizedUrl);
        if (null !== $inPack) {
            throw new LinkInPack(...$inPack);
        }

        $source = new Source($household, $url, $normalizedUrl, $this->urls->detectPlatform($url), $by);
        $this->entityManager->persist($source);
        $this->entityManager->flush();
        $this->bus->dispatch(new FetchSourceMetadata($source->getId()->toRfc4122()));

        return [$source, true];
    }
}
