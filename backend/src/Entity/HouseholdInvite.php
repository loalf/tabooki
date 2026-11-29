<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * An invitation to join a household (App\Household\Invites): a link with a short code
 * (tabooki.xyz/unirse/K7P-2QX) that works once and for a week. The code is kept as is, not
 * hashed, because the invite sheet shows the current link again; guessing one is rate limited.
 */
#[ORM\Entity]
#[ORM\Index(name: 'household_invite_household', columns: ['household_id'])]
class HouseholdInvite
{
    public const string LIFETIME = '7 days';

    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $expiresAt;

    /** When it was copied or shared from the app: it then shows as pending, and a new link takes its place. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $sharedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $acceptedAt = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(onDelete: 'SET NULL')]
    private ?User $acceptedBy = null;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Household $household,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private User $createdBy,
        /** Six characters from an alphabet without look-alikes, shown as "K7P-2QX". */
        #[ORM\Column(length: 6, unique: true)]
        private string $code,
        /** Who it was emailed to, if it was. */
        #[ORM\Column(length: 180, nullable: true)]
        private ?string $email = null,
    ) {
        $this->id = Uuid::v7();
        $this->createdAt = new \DateTimeImmutable();
        $this->expiresAt = $this->createdAt->modify('+'.self::LIFETIME);
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getHousehold(): Household
    {
        return $this->household;
    }

    public function getCreatedBy(): User
    {
        return $this->createdBy;
    }

    public function getCode(): string
    {
        return $this->code;
    }

    /** "K7P-2QX". */
    public function getDisplayCode(): string
    {
        return substr($this->code, 0, 3).'-'.substr($this->code, 3);
    }

    public function getEmail(): ?string
    {
        return $this->email;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getExpiresAt(): \DateTimeImmutable
    {
        return $this->expiresAt;
    }

    public function getSharedAt(): ?\DateTimeImmutable
    {
        return $this->sharedAt;
    }

    public function markShared(): void
    {
        $this->sharedAt ??= new \DateTimeImmutable();
    }

    public function isUsable(\DateTimeImmutable $now): bool
    {
        return null === $this->acceptedAt && $now < $this->expiresAt;
    }

    public function accept(User $user): void
    {
        $this->acceptedAt = new \DateTimeImmutable();
        $this->acceptedBy = $user;
    }
}
