<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\PackRecipeStatus;
use App\Enum\SourceStatus;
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

    /**
     * An admin's fixes to the published recipe, not published yet: the fields as a household's
     * PATCH would send them (recipe:write). Households see the recipe as it is until the next
     * publish applies these (App\Library\Packs::publish()).
     *
     * @var array<string, mixed>|null
     */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $corrections = null;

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
        if (PackRecipeStatus::Draft !== $this->status || 'review' !== $this->state()) {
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

    /**
     * Where it stands, as the back office shows it: extracting, failed (no recipe came out of the
     * link), review, ready, published, corrected (fixes waiting), retiring, retired.
     */
    public function state(): string
    {
        if (null === $this->recipe()) {
            return SourceStatus::Failed === $this->source->getStatus() ? 'failed' : 'extracting';
        }

        return match ($this->status) {
            PackRecipeStatus::Draft => \in_array($this->source->getStatus(), [SourceStatus::Pending, SourceStatus::Extracting], true) ? 'extracting' : 'review',
            PackRecipeStatus::Ready => 'ready',
            PackRecipeStatus::Published => $this->retireOnPublish ? 'retiring' : (null !== $this->corrections ? 'corrected' : 'published'),
            PackRecipeStatus::Retired => 'retired',
        };
    }

    /** Waits for the next publish: ready, corrected or retiring. */
    public function hasChanges(): bool
    {
        return \in_array($this->state(), ['ready', 'corrected', 'retiring'], true);
    }

    /** @return array<string, mixed>|null */
    public function getCorrections(): ?array
    {
        return $this->corrections;
    }

    /** @param array<string, mixed> $fields more fixes, over those already waiting */
    public function correct(array $fields): void
    {
        if (!$this->isPublished()) {
            throw new \LogicException('Only a published recipe keeps its fixes for the next publish: edit a draft directly.');
        }
        $this->corrections = [...($this->corrections ?? []), ...$fields];
    }

    public function discardCorrections(): void
    {
        $this->corrections = null;
    }

    /** Back to being checked: what was waiting for the next publish is dropped. */
    public function discardChanges(): void
    {
        $this->corrections = null;
        $this->retireOnPublish = false;
        if (PackRecipeStatus::Ready === $this->status) {
            $this->status = PackRecipeStatus::Draft;
        }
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
