<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\LibraryEntryState;
use App\Enum\LibraryOrigin;
use App\Repository\LibraryEntryRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Uid\Uuid;

/**
 * One recipe as one household has it: whether it shows in the library, and what the household
 * made of it (favourite, rating, wanted next, its own note, the judgement against its notes).
 *
 * Every recipe a household owns has one, and so does every recipe of a pack it added
 * (docs/RECIPE-PACKS.md): pack recipes are shared rows, so what is the household's own lives here,
 * never on the recipe. The library is "the recipes with a visible entry".
 */
#[ORM\Entity(repositoryClass: LibraryEntryRepository::class)]
#[ORM\UniqueConstraint(name: 'library_entry_household_recipe', columns: ['household_id', 'recipe_id'])]
#[ORM\Index(name: 'library_entry_recipe', columns: ['recipe_id'])]
class LibraryEntry
{
    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    private Uuid $id;

    #[ORM\Column(enumType: LibraryEntryState::class, length: 10, options: ['default' => 'visible'])]
    private LibraryEntryState $state = LibraryEntryState::Visible;

    #[ORM\Column(options: ['default' => false])]
    private bool $favorite = false;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $rating = null;

    /** Wanted in the next menu: the planner picks it before anything else, then sets this back to false. */
    #[ORM\Column(options: ['default' => false])]
    private bool $planNext = false;

    /** The household's own note on a recipe it doesn't own (a pack recipe); its own recipes keep theirs in Recipe::$notes. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $note = null;

    /**
     * What the text model made of the recipe against the household's free-text notes
     * (App\Taste\NotesJudge), and what it read: the notes (hash) and the recipe
     * (Recipe::factsFingerprint()). Stale as soon as either changes; see Recipe::notesJudgementFor().
     *
     * @var array{notes: string, recipe: string, fit: string, when: string, reason: array{es: string, en: string}|null}|null
     */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $notesJudgement = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private \DateTimeImmutable $createdAt;

    public function __construct(
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Household $household,
        #[ORM\ManyToOne(inversedBy: 'entries')]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Recipe $recipe,
        #[ORM\Column(enumType: LibraryOrigin::class, length: 10)]
        private LibraryOrigin $origin,
        /** The pack it came with: leaving the pack takes it away (ON DELETE CASCADE). */
        #[ORM\ManyToOne]
        #[ORM\JoinColumn(onDelete: 'CASCADE')]
        private ?PackSubscription $subscription = null,
    ) {
        $this->id = Uuid::v7();
        $this->createdAt = new \DateTimeImmutable();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getHousehold(): Household
    {
        return $this->household;
    }

    public function getRecipe(): Recipe
    {
        return $this->recipe;
    }

    public function getOrigin(): LibraryOrigin
    {
        return $this->origin;
    }

    public function getSubscription(): ?PackSubscription
    {
        return $this->subscription;
    }

    public function getState(): LibraryEntryState
    {
        return $this->state;
    }

    public function setState(LibraryEntryState $state): void
    {
        $this->state = $state;
    }

    public function isVisible(): bool
    {
        return LibraryEntryState::Visible === $this->state;
    }

    public function isFavorite(): bool
    {
        return $this->favorite;
    }

    public function setFavorite(bool $favorite): void
    {
        $this->favorite = $favorite;
    }

    public function getRating(): ?int
    {
        return $this->rating;
    }

    public function setRating(?int $rating): void
    {
        $this->rating = $rating;
    }

    public function isPlanNext(): bool
    {
        return $this->planNext;
    }

    public function setPlanNext(bool $planNext): void
    {
        $this->planNext = $planNext;
    }

    public function getNote(): ?string
    {
        return $this->note;
    }

    public function setNote(?string $note): void
    {
        $note = null === $note ? null : trim($note);
        $this->note = '' === $note ? null : $note;
    }

    /** @return array{notes: string, recipe: string, fit: string, when: string, reason: array{es: string, en: string}|null}|null */
    public function getNotesJudgement(): ?array
    {
        return $this->notesJudgement;
    }

    /** @param array{notes: string, recipe: string, fit: string, when: string, reason: array{es: string, en: string}|null} $judgement */
    public function setNotesJudgement(array $judgement): void
    {
        $this->notesJudgement = $judgement;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }
}
