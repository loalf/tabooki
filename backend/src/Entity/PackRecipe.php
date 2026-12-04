<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\PackRecipeStatus;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * A link in a pack, and the recipe extracted from it, with its place in the pack (see
 * PackRecipeStatus). A retired one keeps its recipe: past menus still point at it.
 */
#[ORM\Entity]
#[ORM\UniqueConstraint(name: 'pack_recipe_source', columns: ['source_id'])]
class PackRecipe
{
    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    /** Set once extracted (see recipe()). */
    #[ORM\ManyToOne]
    #[ORM\JoinColumn(onDelete: 'SET NULL')]
    private ?Recipe $recipe = null;

    #[ORM\Column(enumType: PackRecipeStatus::class, length: 10, options: ['default' => 'draft'])]
    private PackRecipeStatus $status = PackRecipeStatus::Draft;

    /** Published, and leaves the pack with the next publish. */
    #[ORM\Column(options: ['default' => false])]
    private bool $retireOnPublish = false;

    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $position = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $publishedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $retiredAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct(
        #[ORM\ManyToOne(inversedBy: 'recipes')]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Pack $pack,
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Source $source,
    ) {
        $this->id = Uuid::v7();
        $this->createdAt = new \DateTimeImmutable();
        $this->position = \count($pack->getRecipes());
        $pack->addRecipe($this);
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getPack(): Pack
    {
        return $this->pack;
    }

    public function getSource(): Source
    {
        return $this->source;
    }

    /** The recipe extracted from the link; none while it is being extracted (or if it failed). */
    public function recipe(): ?Recipe
    {
        if (null === $this->recipe) {
            $first = $this->source->getRecipes()->first();
            $this->recipe = false === $first ? null : $first;
        }

        return $this->recipe;
    }

    public function getStatus(): PackRecipeStatus
    {
        return $this->status;
    }

    public function isPublished(): bool
    {
        return PackRecipeStatus::Published === $this->status;
    }

    /** Checked: the next publish sends it to the households that have the pack. */
    public function markReady(): void
    {
        if (PackRecipeStatus::Draft !== $this->status || null === $this->recipe()) {
            throw new \LogicException('Only an extracted draft can be ready.');
        }
        $this->status = PackRecipeStatus::Ready;
    }

    public function markPublished(): void
    {
        $this->status = PackRecipeStatus::Published;
        $this->publishedAt = new \DateTimeImmutable();
    }

    public function willRetire(): bool
    {
        return $this->retireOnPublish;
    }

    public function retireOnPublish(bool $retire = true): void
    {
        if ($retire && !$this->isPublished()) {
            throw new \LogicException('Only a published recipe can be retired.');
        }
        $this->retireOnPublish = $retire;
    }

    public function markRetired(): void
    {
        $this->status = PackRecipeStatus::Retired;
        $this->retireOnPublish = false;
        $this->retiredAt = new \DateTimeImmutable();
    }

    public function getPosition(): int
    {
        return $this->position;
    }

    public function setPosition(int $position): void
    {
        $this->position = $position;
    }

    public function getPublishedAt(): ?\DateTimeImmutable
    {
        return $this->publishedAt;
    }

    public function getRetiredAt(): ?\DateTimeImmutable
    {
        return $this->retiredAt;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
