<?php

declare(strict_types=1);

namespace App\Controller;

use App\Media\MediaStorage;
use App\Repository\HouseholdRepository;
use App\Security\CurrentHousehold;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpKernel\Attribute\AsController;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/**
 * Serves stored media (cached thumbnails, ...) to members of the household that owns it. A recipe
 * pack's (its cover, its recipes' photos) goes to anyone signed in: they are shown before adding it.
 */
#[AsController]
final readonly class MediaController
{
    private const array CONTENT_TYPES = [
        'jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'avif' => 'image/avif',
    ];

    public function __construct(
        private MediaStorage $media,
        private CurrentHousehold $current,
        private HouseholdRepository $households,
    ) {
    }

    #[Route('/api/media/{path}', name: 'api_media', requirements: ['path' => '[0-9a-f-]{36}/[A-Za-z0-9/_.-]+'], methods: ['GET'])]
    public function household(string $path): BinaryFileResponse
    {
        $householdId = explode('/', $path, 2)[0];
        $mine = $householdId === $this->current->household()->getId()->toRfc4122();
        if (!$mine && !$this->isPack($householdId)) {
            throw new NotFoundHttpException();
        }

        return $this->serve($path);
    }

    /** The back office (its own firewall): only recipe packs' media, which is what admins work on. */
    #[Route('/api/admin/media/{path}', name: 'api_admin_media', requirements: ['path' => '[0-9a-f-]{36}/[A-Za-z0-9/_.-]+'], methods: ['GET'])]
    public function admin(string $path): BinaryFileResponse
    {
        if (!$this->isPack(explode('/', $path, 2)[0])) {
            throw new NotFoundHttpException();
        }

        return $this->serve($path);
    }

    private function serve(string $path): BinaryFileResponse
    {
        if (!$this->media->exists($path)) {
            throw new NotFoundHttpException();
        }
        $response = new BinaryFileResponse($this->media->absolutePath($path));
        $response->headers->set('Content-Type', self::CONTENT_TYPES[pathinfo($path, \PATHINFO_EXTENSION)] ?? 'application/octet-stream');
        $response->headers->set('X-Content-Type-Options', 'nosniff');
        // File names carry a content hash, so they never change: cache them for good (privately).
        $response->setPrivate();
        $response->setMaxAge(31536000);
        $response->setImmutable();

        return $response;
    }

    private function isPack(string $householdId): bool
    {
        return Uuid::isValid($householdId) && true === $this->households->find(Uuid::fromString($householdId))?->isPack();
    }
}
