<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\ReportKind;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * A household says something is wrong with a pack recipe ("Avisar de un error"). It can't edit
 * the recipe, so Tabooki's admins read these in the back office and fix it for everyone.
 */
#[ORM\Entity]
#[ORM\Index(name: 'pack_report_open', columns: ['resolved_at', 'created_at'])]
class PackReport
{
    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $resolvedAt = null;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Pack $pack,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Recipe $recipe,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Household $household,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(onDelete: 'SET NULL')]
        private ?User $user,
        #[ORM\Column(enumType: ReportKind::class, length: 12)]
        private ReportKind $kind,
        #[ORM\Column(type: Types::TEXT, nullable: true)]
        private ?string $text,
    ) {
        $this->id = Uuid::v7();
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getPack(): Pack
    {
        return $this->pack;
    }

    public function getRecipe(): Recipe
    {
        return $this->recipe;
    }

    public function getHousehold(): Household
    {
        return $this->household;
    }

    public function getUser(): ?User
    {
        return $this->user;
    }

    public function getKind(): ReportKind
    {
        return $this->kind;
    }

    public function getText(): ?string
    {
        return $this->text;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getResolvedAt(): ?\DateTimeImmutable
    {
        return $this->resolvedAt;
    }

    public function isResolved(): bool
    {
        return null !== $this->resolvedAt;
    }

    public function resolve(): void
    {
        $this->resolvedAt ??= new \DateTimeImmutable();
    }
}
