<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\GetCollection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\Uid\Uuid;

/**
 * A phone signed in to the Tabooki app (iOS/Android). The app isn't on the API's origin, so it
 * can't use the session cookie: it signs in at POST /api/app/login or /api/app/google and then
 * sends "Authorization: Bearer tba_…" (the app firewall in security.yaml). Only the token's
 * SHA-256 hash is stored. Like the web's remember-me cookie, it lasts while it's used: a year
 * without use and it stops working.
 */
#[ORM\Entity]
#[ApiResource(
    operations: [
        // "Signed-in phones" in Settings; deleting one signs that phone out.
        new GetCollection(uriTemplate: '/app-sessions', order: ['lastUsedAt' => 'DESC'], paginationEnabled: false),
        new Delete(uriTemplate: '/app-sessions/{id}'),
    ],
    normalizationContext: ['groups' => ['app_session:read']],
)]
class AppSession
{
    public const string PREFIX = 'tba_';
    public const string LIFETIME = '1 year';
    /** How stale lastUsedAt may get before a request writes it again. */
    private const string TOUCH_EVERY = '1 hour';

    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    #[Groups(['app_session:read'])]
    private Uuid $id;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $user;

    #[ORM\Column(length: 64, unique: true)]
    private string $tokenHash;

    /** Which phone, as the app reports it, e.g. "iPhone 17". */
    #[ORM\Column(length: 60)]
    #[Groups(['app_session:read'])]
    private string $name;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    #[Groups(['app_session:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    #[Groups(['app_session:read'])]
    private \DateTimeImmutable $lastUsedAt;

    /**
     * @param string $token the secret the app was given (see issue())
     */
    private function __construct(User $user, string $name, string $token)
    {
        $this->id = Uuid::v7();
        $this->user = $user;
        $name = trim($name);
        $this->name = mb_substr('' !== $name ? $name : 'Phone', 0, 60);
        $this->tokenHash = self::hash($token);
        $this->createdAt = new \DateTimeImmutable();
        $this->lastUsedAt = $this->createdAt;
    }

    /** @return array{self, string} the session and its secret, which is never stored */
    public static function issue(User $user, string $name): array
    {
        $token = self::PREFIX.rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');

        return [new self($user, $name, $token), $token];
    }

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getUser(): User
    {
        return $this->user;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getLastUsedAt(): \DateTimeImmutable
    {
        return $this->lastUsedAt;
    }

    public function isExpired(\DateTimeImmutable $now = new \DateTimeImmutable()): bool
    {
        return $this->lastUsedAt < $now->modify('-'.self::LIFETIME);
    }

    /** @return bool whether it changed (and needs a flush) */
    public function touch(\DateTimeImmutable $now = new \DateTimeImmutable()): bool
    {
        if ($this->lastUsedAt > $now->modify('-'.self::TOUCH_EVERY)) {
            return false;
        }
        $this->lastUsedAt = $now;

        return true;
    }

    /** For tests: pretend it was last used at $when. */
    public function setLastUsedAt(\DateTimeImmutable $when): void
    {
        $this->lastUsedAt = $when;
    }
}
