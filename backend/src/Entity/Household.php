<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\HouseholdKind;
use App\Repository\HouseholdRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * A household shares one recipe library, meal plans and shopping lists.
 * Every household-owned table references it, so the app can host more than one later.
 */
#[ORM\Entity(repositoryClass: HouseholdRepository::class)]
class Household
{
    public const int DEFAULT_SERVINGS = 4;

    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(enumType: HouseholdKind::class, length: 10, options: ['default' => 'household'])]
    private HouseholdKind $kind = HouseholdKind::Household;

    /** When it was offered recipe packs to start with (once, after the first sign-in); null: not yet. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $packsOfferedAt = null;

    public function __construct(
        #[ORM\Column(length: 100)]
        private string $name,

        #[ORM\Column(type: Types::SMALLINT, options: ['default' => self::DEFAULT_SERVINGS])]
        private int $defaultServings = self::DEFAULT_SERVINGS,
    ) {
        $this->id = Uuid::v7();
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function setName(string $name): void
    {
        $this->name = $name;
    }

    public function getDefaultServings(): int
    {
        return $this->defaultServings;
    }

    public function setDefaultServings(int $defaultServings): void
    {
        $this->defaultServings = $defaultServings;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    /** The household behind a recipe pack, which no user belongs to. */
    public static function forPack(string $title): self
    {
        $household = new self(mb_substr($title, 0, 100));
        $household->kind = HouseholdKind::Pack;

        return $household;
    }

    public function getKind(): HouseholdKind
    {
        return $this->kind;
    }

    public function isPack(): bool
    {
        return HouseholdKind::Pack === $this->kind;
    }

    public function wasOfferedPacks(): bool
    {
        return null !== $this->packsOfferedAt;
    }

    public function markOfferedPacks(): void
    {
        $this->packsOfferedAt ??= new \DateTimeImmutable();
    }
}
