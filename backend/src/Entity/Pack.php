<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\Language;
use App\Enum\PackStatus;
use App\Repository\PackRepository;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * A recipe pack: recipes Tabooki chooses and keeps up to date, which households add to their
 * library (docs/RECIPE-PACKS.md). Its recipes stay the pack's: households that added it read the
 * same rows, so a fix reaches them all. It owns a household of its own (HouseholdKind::Pack), where
 * its sources and recipes live.
 */
#[ORM\Entity(repositoryClass: PackRepository::class)]
#[ORM\Index(name: 'pack_status_position', columns: ['status', 'position'])]
class Pack
{
    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    #[ORM\OneToOne(cascade: ['persist'])]
    #[ORM\JoinColumn(nullable: false, unique: true, onDelete: 'CASCADE')]
    private Household $household;

    #[ORM\Column(length: 300, options: ['default' => ''])]
    private string $description = '';

    /** Stored media path (MediaStorage), under the pack household's folder. */
    #[ORM\Column(length: 255, nullable: true)]
    private ?string $coverPath = null;

    /** Order in the app's list of packs (the language of the reader comes first). */
    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $position = 0;

    #[ORM\Column(enumType: PackStatus::class, length: 10, options: ['default' => 'draft'])]
    private PackStatus $status = PackStatus::Draft;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?\DateTimeImmutable $publishedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    /** @var Collection<int, PackRecipe> */
    #[ORM\OneToMany(targetEntity: PackRecipe::class, mappedBy: 'pack', cascade: ['persist'])]
    #[ORM\OrderBy(['position' => 'ASC', 'createdAt' => 'ASC'])]
    private Collection $recipes;

    public function __construct(
        #[ORM\Column(length: 100)]
        private string $title,
        #[ORM\Column(enumType: Language::class, length: 2)]
        private Language $language,
    ) {
        $this->id = Uuid::v7();
        $this->household = Household::forPack($title);
        $this->createdAt = new \DateTimeImmutable();
        $this->recipes = new ArrayCollection();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getHousehold(): Household
    {
        return $this->household;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function setTitle(string $title): void
    {
        $this->title = $title;
        $this->household->setName(mb_substr($title, 0, 100));
    }

    public function getDescription(): string
    {
        return $this->description;
    }

    public function setDescription(string $description): void
    {
        $this->description = trim($description);
    }

    public function getLanguage(): Language
    {
        return $this->language;
    }

    public function setLanguage(Language $language): void
    {
        $this->language = $language;
    }

    public function getCoverPath(): ?string
    {
        return $this->coverPath;
    }

    public function setCoverPath(?string $coverPath): void
    {
        $this->coverPath = $coverPath;
    }

    public function getPosition(): int
    {
        return $this->position;
    }

    public function setPosition(int $position): void
    {
        $this->position = $position;
    }

    public function getStatus(): PackStatus
    {
        return $this->status;
    }

    public function isPublished(): bool
    {
        return PackStatus::Published === $this->status;
    }

    public function markPublished(): void
    {
        $this->status = PackStatus::Published;
        $this->publishedAt = new \DateTimeImmutable();
    }

    public function retire(): void
    {
        $this->status = PackStatus::Retired;
    }

    public function getPublishedAt(): ?\DateTimeImmutable
    {
        return $this->publishedAt;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    /** @return list<PackRecipe> in the pack's order */
    public function getRecipes(): array
    {
        return array_values($this->recipes->toArray());
    }

    /** @return list<PackRecipe> what households have of it */
    public function publishedRecipes(): array
    {
        return array_values(array_filter($this->getRecipes(), static fn (PackRecipe $r): bool => $r->isPublished()));
    }

    public function addRecipe(PackRecipe $recipe): void
    {
        $this->recipes->add($recipe);
    }
}
