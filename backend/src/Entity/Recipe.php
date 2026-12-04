<?php

declare(strict_types=1);

namespace App\Entity;

use ApiPlatform\Doctrine\Orm\Filter\ExactFilter;
use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use ApiPlatform\Metadata\QueryParameter;
use App\Dto\PackReportInput;
use App\Dto\RecipeLibraryInput;
use App\Enum\Allergen;
use App\Enum\Course;
use App\Enum\Diet;
use App\Enum\FoodGroup;
use App\Enum\Heaviness;
use App\Enum\Language;
use App\Enum\LibraryOrigin;
use App\Enum\MealType;
use App\Enum\SourceStatus;
use App\Filter\RecipeFavoriteFilter;
use App\Filter\RecipeSearchFilter;
use App\Filter\RecipeTagsFilter;
use App\Food\Nutrition;
use App\Library\SearchText;
use App\Planning\RecipeFacts;
use App\Repository\RecipeRepository;
use App\State\PackRecipeProcessor;
use App\State\RecipeProcessor;
use App\State\RecipeProvider;
use App\State\ReextractRecipeProcessor;
use App\Taste\Conflict;
use App\Taste\Names;
use App\Translation\RecipeText;
use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\Common\Collections\Criteria;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Bridge\Doctrine\Types\UuidType;
use Symfony\Component\Serializer\Attribute\Groups;
use Symfony\Component\TypeInfo\Type\BuiltinType;
use Symfony\Component\TypeInfo\TypeIdentifier;
use Symfony\Component\Uid\Uuid;
use Symfony\Component\Validator\Constraints as Assert;

#[ORM\Entity(repositoryClass: RecipeRepository::class)]
#[ORM\Index(name: 'recipe_household_created', columns: ['household_id', 'created_at'])]
#[ORM\HasLifecycleCallbacks]
#[ApiResource(
    operations: [
        // The whole library in one response (household scale), in a light shape for the grid.
        new GetCollection(
            normalizationContext: ['groups' => ['recipe:list']],
            provider: RecipeProvider::class,
            order: ['createdAt' => 'DESC', 'id' => 'DESC'],
            paginationEnabled: false,
            parameters: [
                'q' => new QueryParameter(
                    filter: new RecipeSearchFilter(),
                    schema: ['type' => 'string'],
                    description: 'Words to look for in the title, tags and ingredients (case and accent insensitive)',
                    castToArray: false,
                ),
                'tags' => new QueryParameter(
                    filter: new RecipeTagsFilter(),
                    schema: ['type' => 'string'],
                    description: 'Only recipes that have all of these tags',
                    castToArray: true,
                ),
                'needsReview' => new QueryParameter(
                    filter: new ExactFilter(),
                    property: 'needsReview',
                    schema: ['type' => 'boolean'],
                    description: 'Only extracted recipes nobody has checked yet',
                    nativeType: new BuiltinType(TypeIdentifier::BOOL),
                    castToNativeType: true,
                    castToArray: false,
                ),
                'favorite' => new QueryParameter(
                    filter: RecipeFavoriteFilter::class,
                    schema: ['type' => 'boolean'],
                    description: 'Only favorites (true) or only non-favorites (false)',
                    castToArray: false,
                ),
            ],
        ),
        new Get(provider: RecipeProvider::class),
        new Post(processor: RecipeProcessor::class),
        new Patch(provider: RecipeProvider::class, processor: RecipeProcessor::class),
        new Post(
            uriTemplate: '/recipes/{id}/extract',
            status: 202,
            description: 'Extract the recipe again from its link, with the current model, rewriting it in place (rating, favorite and planned meals stay). Follow it through source.status.',
            input: false,
            read: false,
            processor: ReextractRecipeProcessor::class,
            name: 'recipe_reextract',
        ),
        new Post(
            uriTemplate: '/recipes/{id}/library',
            status: 204,
            description: 'Hide a recipe that came with a pack (it leaves the library and the menus from today on, and stays out when the pack is updated), or bring it back.',
            input: RecipeLibraryInput::class,
            denormalizationContext: ['groups' => ['recipe:pack']],
            output: false,
            read: false,
            processor: PackRecipeProcessor::class,
            name: 'recipe_library',
        ),
        new Post(
            uriTemplate: '/recipes/{id}/report',
            status: 204,
            description: 'Say what is wrong with a recipe that came with a pack: Tabooki fixes it for everyone who has it.',
            input: PackReportInput::class,
            denormalizationContext: ['groups' => ['recipe:pack']],
            output: false,
            read: false,
            processor: PackRecipeProcessor::class,
            name: 'recipe_report',
        ),
        // Only its owner deletes a recipe: a pack recipe is hidden or its pack left instead.
        new Delete(security: 'object.isOwnedBy(user.getHousehold())'),
    ],
    normalizationContext: ['groups' => ['recipe:read']],
    denormalizationContext: ['groups' => ['recipe:write']],
    security: "is_granted('ROLE_USER')",
)]
class Recipe implements HouseholdOwned
{
    public const int MAX_TAGS = 20;

    /** The facts someone can fix by hand. */
    public const array FACTS = ['heaviness', 'course', 'spice', 'foodGroups', 'optionalFoodGroups'];

    /** 2: the facts include each ingredient line's weight (docs/INGREDIENT-KNOWLEDGE.md). */
    public const int FACTS_VERSION = 2;

    #[ORM\Id]
    #[ORM\Column(type: UuidType::NAME, unique: true)]
    #[Groups(['recipe:read', 'recipe:list'])]
    private Uuid $id;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Household $household;

    /** The link this recipe comes from; null for recipes typed in by hand. */
    #[ORM\ManyToOne(inversedBy: 'recipes')]
    #[ORM\JoinColumn(onDelete: 'SET NULL')]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private ?Source $source = null;

    #[ORM\Column(length: 200)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    #[Assert\NotBlank]
    #[Assert\Length(max: 200)]
    private string $title = '';

    #[ORM\Column(enumType: Language::class, length: 2)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private Language $language = Language::Es;

    #[ORM\Column(type: Types::SMALLINT)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    #[Assert\Range(min: 1, max: 50)]
    private int $servings = Household::DEFAULT_SERVINGS;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    #[Groups(['recipe:read', 'recipe:write'])]
    #[Assert\Range(min: 0, max: 1440)]
    private ?int $prepMinutes = null;

    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    #[Groups(['recipe:read', 'recipe:write'])]
    #[Assert\Range(min: 0, max: 1440)]
    private ?int $cookMinutes = null;

    /** @var list<string> MealType values */
    #[ORM\Column(name: 'meal_types', type: Types::JSON, options: ['jsonb' => true])]
    private array $mealTypeValues = [MealType::Lunch->value, MealType::Dinner->value];

    /** @var list<string> lowercase, unique */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    #[Assert\Count(max: self::MAX_TAGS)]
    #[Assert\All([new Assert\Length(max: 40)])]
    private array $tags = [];

    /** @var Collection<int, RecipeIngredient> */
    #[ORM\OneToMany(targetEntity: RecipeIngredient::class, mappedBy: 'recipe', cascade: ['persist', 'remove'], orphanRemoval: true)]
    #[ORM\OrderBy(['position' => \SortDirection::Ascending])]
    #[Assert\Valid]
    #[Assert\Count(max: 150)]
    private Collection $ingredients;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    #[Groups(['recipe:read', 'recipe:write'])]
    #[Assert\Count(max: 100)]
    #[Assert\All([new Assert\NotBlank(), new Assert\Length(max: 4000)])]
    private array $steps = [];

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    #[Groups(['recipe:read', 'recipe:write'])]
    #[Assert\Length(max: 10000)]
    private ?string $notes = null;

    /**
     * Favourite, rating and wanted next are the reading household's, kept in its LibraryEntry
     * (see viewAs()): these mirror them for the API, and hold what was set before the recipe had
     * an entry (a new recipe, until assignHousehold()).
     */
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private bool $favorite = false;

    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    #[Assert\Range(min: 1, max: 5)]
    private ?int $rating = null;

    /** Wanted in the next menu: the planner picks it before anything else, then sets this back to false. */
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private bool $planNext = false;

    /** @var Collection<int, LibraryEntry> every household's entry for it (EXTRA_LAZY: read through entryFor()) */
    #[ORM\OneToMany(targetEntity: LibraryEntry::class, mappedBy: 'recipe', cascade: ['persist'], fetch: 'EXTRA_LAZY')]
    private Collection $entries;

    /** The household reading the recipe (not stored): whose favourite, rating and notes judgement it shows. */
    private ?Household $viewer = null;

    /** @var array<string, LibraryEntry|null> entries already looked up, by household id (not stored) */
    private array $boundEntries = [];

    /** The published pack it is read from, by a household that hasn't added it (not stored, see RecipeProvider). */
    private ?Pack $previewPack = null;

    /**
     * What it has against the household's likings (App\Taste\Taste::conflicts()), firmest first.
     * Not stored: RecipeProvider fills it in when the household has said what it likes.
     *
     * @var list<array<string, mixed>>|null
     */
    #[Groups(['recipe:read', 'recipe:list'])]
    #[ApiProperty(schema: ['type' => ['array', 'null'], 'items' => Conflict::API_SCHEMA])]
    private ?array $tasteConflicts = null;

    /**
     * What can stand in for its ingredients, by ingredient key (App\Food\Substitutes). Not stored:
     * RecipeProvider fills it in when one recipe is read.
     *
     * @var array<string, list<array{key: string, name: array{es: string, en: string}, ratio: float, note: array{es: string, en: string}|null}>>
     */
    #[Groups(['recipe:read'])]
    #[ApiProperty(schema: [
        'type' => ['object', 'null'],
        'description' => 'By ingredient key, best first; null when there are none',
        'additionalProperties' => ['type' => 'array', 'items' => [
            'type' => 'object',
            'required' => ['key', 'name', 'ratio', 'note'],
            'properties' => [
                'key' => ['type' => 'string'],
                'name' => Names::API_SCHEMA,
                'ratio' => ['type' => 'number', 'description' => 'Grams of it for each gram of the ingredient'],
                'note' => ['anyOf' => [Names::API_SCHEMA, ['type' => 'null']]],
            ],
        ]],
    ])]
    private array $substitutes = [];

    /**
     * The judgement for the household's notes as they are now, when it is good or poor.
     * Not stored: RecipeProvider fills it in.
     *
     * @var array{fit: string, when: string, reason: array{es: string, en: string}|null}|null
     */
    #[Groups(['recipe:read', 'recipe:list'])]
    #[ApiProperty(schema: ['type' => ['object', 'null'], 'required' => ['fit', 'when'], 'properties' => [
        'fit' => ['type' => 'string', 'enum' => ['good', 'poor']],
        'when' => ['type' => 'string', 'enum' => ['always', 'weekdays', 'weekends', 'lunch', 'dinner']],
        'reason' => ['type' => ['object', 'null'], 'required' => ['es', 'en'], 'properties' => ['es' => ['type' => 'string'], 'en' => ['type' => 'string']]],
    ]])]
    private ?array $notesFit = null;

    /** Last day it was on the menu, up to today; null if never. Not stored: RecipeProvider fills it in. */
    private ?\DateTimeImmutable $lastCookedOn = null;

    /** Extracted automatically and not checked by anyone yet (some quantities or steps may be missing). */
    #[ORM\Column(options: ['default' => false])]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private bool $needsReview = false;

    /** The extraction's own estimate (0-1); null for recipes typed by hand. */
    #[ORM\Column(nullable: true)]
    #[Groups(['recipe:read'])]
    private ?float $confidence = null;

    /** Model that extracted it; null for recipes typed by hand. */
    #[ORM\Column(length: 120, nullable: true)]
    #[Groups(['recipe:read'])]
    private ?string $extractedBy = null;

    /** When it was (last) extracted; null for recipes typed by hand. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    #[Groups(['recipe:read'])]
    private ?\DateTimeImmutable $extractedAt = null;

    /**
     * How filling it is, how spicy, and what it contains (docs/PLAN.md §6.2): read by the text
     * model (App\Planning\RecipeAnnotator) after it is added and when its title or ingredients
     * change. Null and empty until then. A field fixed by hand is never overwritten.
     */
    #[ORM\Column(enumType: Heaviness::class, length: 10, nullable: true)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private ?Heaviness $heaviness = null;

    /** What it is in a meal: whole on its own, a main that wants a side, a side or a starter (null: not read yet, planned as whole). */
    #[ORM\Column(enumType: Course::class, length: 10, nullable: true)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    private ?Course $course = null;

    /** 0 not spicy, 1 mild, 2 hot. */
    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    #[Groups(['recipe:read', 'recipe:list', 'recipe:write'])]
    #[Assert\Range(min: 0, max: 2)]
    private ?int $spice = null;

    /** @var list<string> FoodGroup values of the ingredients the dish needs */
    #[ORM\Column(name: 'food_groups', type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $foodGroupValues = [];

    /** @var list<string> FoodGroup values only its optional ingredients bring */
    #[ORM\Column(name: 'optional_food_groups', type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $optionalFoodGroupValues = [];

    /** Fingerprint of the text the model read the facts from (factsFingerprint()); null if it hasn't. */
    #[ORM\Column(length: 32, nullable: true)]
    private ?string $factsFrom = null;

    /**
     * Added up from the lines' weights and their foods (App\Food\Nutrition), whenever the lines
     * are weighed: per serving, with how much of it is known. Null while too little is.
     *
     * @var array<string, int|float>|null
     */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    #[Groups(['recipe:read', 'recipe:list'])]
    #[ApiProperty(schema: ['type' => ['object', 'null'], 'required' => [...Nutrition::FIELDS, 'coverage', 'unweighed'], 'properties' => [
        'kcal' => ['type' => 'integer'],
        'protein' => ['type' => 'number'],
        'fat' => ['type' => 'number'],
        'saturatedFat' => ['type' => 'number'],
        'carbs' => ['type' => 'number'],
        'sugar' => ['type' => 'number'],
        'fiber' => ['type' => 'number'],
        'salt' => ['type' => 'number'],
        'coverage' => ['type' => 'number', 'description' => 'Share of the weighed grams whose figures are known, 0 to 1.'],
        'unweighed' => ['type' => 'integer', 'description' => 'Lines nobody could weigh, left out.'],
    ]])]
    private ?array $nutrition = null;

    /** @var list<string> Allergen values of the foods the dish needs */
    #[ORM\Column(name: 'allergens', type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $allergenValues = [];

    /** @var list<string> Allergen values only its optional lines bring */
    #[ORM\Column(name: 'optional_allergens', type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $optionalAllergenValues = [];

    /** Every line the dish needs has a described food: what isn't in `allergens` isn't in the dish. */
    #[ORM\Column(options: ['default' => false])]
    private bool $allergensComplete = false;

    /** @var list<string> facts fixed by hand (FACTS), which the model leaves alone */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true, 'default' => '[]'])]
    private array $factsEdited = [];

    /** Title, tags and ingredients, lowercased and without accents: what the library search matches. */
    #[ORM\Column(type: Types::TEXT, options: ['default' => ''])]
    private string $searchText = '';

    /**
     * The recipe's text in the other language (App\Translation\RecipeText::toArray()), and the hash
     * of the text it was translated from. Dropped as soon as that text changes; the background
     * translation writes it again.
     *
     * @var array{from: string, text: array<mixed>}|null
     */
    #[ORM\Column(type: Types::JSON, nullable: true, options: ['jsonb' => true])]
    private ?array $translation = null;

    /** The text and its translation as they were before an edit (RecipeProvider remembers them). Not stored. */
    private ?RecipeText $textBeforeEdit = null;

    private ?RecipeText $translationBeforeEdit = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    #[Groups(['recipe:read'])]
    private \DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    #[Groups(['recipe:read'])]
    private \DateTimeImmutable $updatedAt;

    public function __construct()
    {
        $this->id = Uuid::v7();
        $this->ingredients = new ArrayCollection();
        $this->entries = new ArrayCollection();
        $this->createdAt = new \DateTimeImmutable();
        $this->updatedAt = $this->createdAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getHousehold(): Household
    {
        return $this->household;
    }

    /** Its owner, which gets it in its library (with whatever favourite or rating was set before). */
    public function assignHousehold(Household $household): void
    {
        $this->household = $household;
        $entry = $this->entryFor($household);
        if (null === $entry) {
            $entry = new LibraryEntry($household, $this, LibraryOrigin::Own);
            $entry->setFavorite($this->favorite);
            $entry->setRating($this->rating);
            $entry->setPlanNext($this->planNext);
            $this->entries->add($entry);
            $this->bindEntry($household, $entry);
        }
        $this->viewAs($household);
    }

    /** Whose favourite, rating, wanted-next and notes judgement the recipe shows from now on. */
    public function viewAs(Household $household): void
    {
        $this->viewer = $household;
    }

    public function getViewer(): ?Household
    {
        return $this->viewer;
    }

    /** Entries changed in the database behind Doctrine's back (App\Library\Packs): look them up again. */
    public function forgetEntries(): void
    {
        // The collection stays uninitialized (EXTRA_LAZY): entryFor() asks the database.
        $this->boundEntries = [];
    }

    /** What a household made of it, already looked up (see LibraryEntryRepository::bind()). */
    public function bindEntry(Household $household, ?LibraryEntry $entry): void
    {
        $this->boundEntries[$household->getId()->toRfc4122()] = $entry;
    }

    /** The household's entry for this recipe: none when it isn't in its library and never was. */
    public function entryFor(Household $household): ?LibraryEntry
    {
        $key = $household->getId()->toRfc4122();
        if (!\array_key_exists($key, $this->boundEntries)) {
            $found = $this->entries->matching(Criteria::create()->where(Criteria::expr()->eq('household', $household)))->first();
            $this->boundEntries[$key] = false === $found ? null : $found;
        }

        return $this->boundEntries[$key];
    }

    private function viewerEntry(): ?LibraryEntry
    {
        return null === $this->viewer ? null : $this->entryFor($this->viewer);
    }

    /**
     * The pack it came with, for the household reading it; null for its own recipes.
     *
     * @return array{id: string, title: string, added: bool}|null
     */
    #[Groups(['recipe:read', 'recipe:list'])]
    #[ApiProperty(description: 'The pack it came with: it can be favourited, rated, planned and hidden, but not edited. Not added: a recipe of a pack the household hasn\'t added, only to read. Null for the household\'s own recipes.', schema: [
        'type' => ['object', 'null'], 'required' => ['id', 'title', 'added'],
        'properties' => ['id' => ['type' => 'string', 'format' => 'uuid'], 'title' => ['type' => 'string'], 'added' => ['type' => 'boolean']],
    ])]
    public function getFromPack(): ?array
    {
        $pack = $this->viewerEntry()?->getSubscription()?->getPack();
        $added = null !== $pack;
        $pack ??= $this->previewPack;

        return null === $pack ? null : ['id' => $pack->getId()->toRfc4122(), 'title' => $pack->getTitle(), 'added' => $added];
    }

    /** Read from a published pack the household hasn't added (see getFromPack()). */
    public function previewFrom(Pack $pack): void
    {
        $this->previewPack = $pack;
    }

    /** The household's own note on a recipe that came with a pack (whose notes are Tabooki's). */
    #[Groups(['recipe:read', 'recipe:write'])]
    #[Assert\Length(max: 10000)]
    public function getHouseholdNote(): ?string
    {
        return $this->viewerEntry()?->getNote();
    }

    public function setHouseholdNote(?string $note): void
    {
        $this->viewerEntry()?->setNote($note);
    }

    /** Whether the household owns it (it saved or typed it), rather than having it from a pack. */
    public function isOwnedBy(Household $household): bool
    {
        return isset($this->household) && $this->household->getId()->equals($household->getId());
    }

    public function getSource(): ?Source
    {
        return $this->source;
    }

    public function setSource(?Source $source): void
    {
        $this->source = $source;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function setTitle(string $title): void
    {
        $this->title = trim($title);
    }

    public function getLanguage(): Language
    {
        return $this->language;
    }

    public function setLanguage(Language $language): void
    {
        $this->language = $language;
    }

    public function getServings(): int
    {
        return $this->servings;
    }

    public function setServings(int $servings): void
    {
        $this->servings = $servings;
    }

    public function getPrepMinutes(): ?int
    {
        return $this->prepMinutes;
    }

    public function setPrepMinutes(?int $prepMinutes): void
    {
        $this->prepMinutes = $prepMinutes;
    }

    public function getCookMinutes(): ?int
    {
        return $this->cookMinutes;
    }

    public function setCookMinutes(?int $cookMinutes): void
    {
        $this->cookMinutes = $cookMinutes;
    }

    #[Groups(['recipe:read', 'recipe:list'])]
    public function getTotalMinutes(): ?int
    {
        if (null === $this->prepMinutes && null === $this->cookMinutes) {
            return null;
        }

        return ($this->prepMinutes ?? 0) + ($this->cookMinutes ?? 0);
    }

    /** @return list<MealType> */
    #[Groups(['recipe:read', 'recipe:list'])]
    public function getMealTypes(): array
    {
        return array_map(MealType::from(...), $this->mealTypeValues);
    }

    /** @param list<MealType> $mealTypes */
    #[Groups(['recipe:write'])]
    public function setMealTypes(array $mealTypes): void
    {
        $values = array_map(static fn (MealType $type): string => $type->value, $mealTypes);
        // Keep a stable order (lunch, dinner) whatever order the client sends.
        $this->mealTypeValues = array_values(array_filter(
            array_map(static fn (MealType $type): string => $type->value, MealType::cases()),
            static fn (string $value): bool => \in_array($value, $values, true),
        ));
    }

    /** @return list<string> */
    public function getTags(): array
    {
        return $this->tags;
    }

    /** @param list<string> $tags */
    public function setTags(array $tags): void
    {
        $this->tags = self::normalizeTags($tags);
    }

    /**
     * Lowercase, single spaces, no blanks or repeats.
     *
     * @param list<string> $tags
     *
     * @return list<string>
     */
    public static function normalizeTags(array $tags): array
    {
        $normalized = [];
        foreach ($tags as $tag) {
            $tag = mb_strtolower(trim((string) preg_replace('/\s+/u', ' ', $tag)));
            if ('' !== $tag && !\in_array($tag, $normalized, true)) {
                $normalized[] = $tag;
            }
        }

        return $normalized;
    }

    /** @return list<RecipeIngredient> */
    #[Groups(['recipe:read'])]
    public function getIngredients(): array
    {
        return array_values($this->ingredients->toArray());
    }

    /**
     * Replaces the whole ingredient list (the API always sends it complete), keeping the given order.
     *
     * @param list<RecipeIngredient> $ingredients
     */
    #[Groups(['recipe:write'])]
    public function setIngredients(array $ingredients): void
    {
        $this->ingredients->clear();
        foreach ($ingredients as $position => $ingredient) {
            $ingredient->attachTo($this, $position);
            $this->ingredients->add($ingredient);
        }
    }

    /** @return list<string> */
    public function getSteps(): array
    {
        return $this->steps;
    }

    /** @param list<string> $steps */
    public function setSteps(array $steps): void
    {
        $this->steps = self::normalizeSteps($steps);
    }

    /**
     * @param list<string> $steps
     *
     * @return list<string> trimmed, without blank ones
     */
    public static function normalizeSteps(array $steps): array
    {
        return array_values(array_filter(array_map(trim(...), $steps), static fn (string $step): bool => '' !== $step));
    }

    public function getNotes(): ?string
    {
        return $this->notes;
    }

    public function setNotes(?string $notes): void
    {
        $notes = null === $notes ? null : trim($notes);
        $this->notes = '' === $notes ? null : $notes;
    }

    public function isFavorite(): bool
    {
        return $this->viewerEntry()?->isFavorite() ?? $this->favorite;
    }

    public function setFavorite(bool $favorite): void
    {
        $this->favorite = $favorite;
        $this->viewerEntry()?->setFavorite($favorite);
    }

    public function getRating(): ?int
    {
        $entry = $this->viewerEntry();

        return null === $entry ? $this->rating : $entry->getRating();
    }

    public function setRating(?int $rating): void
    {
        $this->rating = $rating;
        $this->viewerEntry()?->setRating($rating);
    }

    public function isPlanNext(): bool
    {
        return $this->viewerEntry()?->isPlanNext() ?? $this->planNext;
    }

    public function setPlanNext(bool $planNext): void
    {
        $this->planNext = $planNext;
        $this->viewerEntry()?->setPlanNext($planNext);
    }

    /** Last day it was on the menu, up to today (YYYY-MM-DD); null if never. */
    #[Groups(['recipe:read', 'recipe:list'])]
    #[ApiProperty(schema: ['type' => ['string', 'null'], 'format' => 'date'])]
    public function getLastCookedOn(): ?string
    {
        return $this->lastCookedOn?->format('Y-m-d');
    }

    public function setLastCookedOn(?\DateTimeImmutable $lastCookedOn): void
    {
        $this->lastCookedOn = $lastCookedOn;
    }

    /**
     * Null rather than empty: an empty map would go out as a JSON list.
     *
     * @return array<string, list<array{key: string, name: array{es: string, en: string}, ratio: float, note: array{es: string, en: string}|null}>>|null
     */
    public function getSubstitutes(): ?array
    {
        return [] === $this->substitutes ? null : $this->substitutes;
    }

    /** @param array<string, list<array{key: string, name: array{es: string, en: string}, ratio: float, note: array{es: string, en: string}|null}>> $substitutes */
    public function setSubstitutes(array $substitutes): void
    {
        $this->substitutes = $substitutes;
    }

    /** @return list<array<string, mixed>>|null */
    public function getTasteConflicts(): ?array
    {
        return $this->tasteConflicts;
    }

    /** @param list<array<string, mixed>>|null $conflicts */
    public function setTasteConflicts(?array $conflicts): void
    {
        $this->tasteConflicts = $conflicts;
    }

    /** @return array{fit: string, when: string, reason: array{es: string, en: string}|null}|null */
    public function getNotesFit(): ?array
    {
        return $this->notesFit;
    }

    /** @param array{fit: string, when: string, reason: array{es: string, en: string}|null}|null $fit */
    public function setNotesFit(?array $fit): void
    {
        $this->notesFit = $fit;
    }

    /**
     * The model's judgement against these notes, if it was made for them and for the recipe as it is now.
     *
     * @return array{fit: string, when: string, reason: array{es: string, en: string}|null}|null
     */
    public function notesJudgementFor(?string $notesHash): ?array
    {
        $judgement = $this->viewerEntry()?->getNotesJudgement();
        if (null === $notesHash || null === $judgement || $judgement['notes'] !== $notesHash || $judgement['recipe'] !== $this->factsFingerprint()) {
            return null;
        }

        $reason = $judgement['reason'];

        // (jsonb keeps object keys in its own order.)
        return ['fit' => $judgement['fit'], 'when' => $judgement['when'], 'reason' => null === $reason ? null : ['es' => $reason['es'], 'en' => $reason['en']]];
    }

    public function needsNotesJudgement(string $notesHash): bool
    {
        return null === $this->notesJudgementFor($notesHash);
    }

    /**
     * Keeps what the model said, if the recipe is still what it read ($from: its fingerprint then).
     *
     * @param array{es: string, en: string}|null $reason
     */
    public function judgeNotes(string $notesHash, string $from, string $fit, string $when, ?array $reason): bool
    {
        $entry = $this->viewerEntry();
        if (null === $entry || $from !== $this->factsFingerprint()) {
            return false;
        }
        $entry->setNotesJudgement(['notes' => $notesHash, 'recipe' => $from, 'fit' => $fit, 'when' => $when, 'reason' => $reason]);

        return true;
    }

    public function getNeedsReview(): bool
    {
        return $this->needsReview;
    }

    /** Marking the last unchecked recipe of a link as reviewed makes the link "ready". */
    public function setNeedsReview(bool $needsReview): void
    {
        $this->needsReview = $needsReview;
        $source = $this->source;
        if (!$needsReview && null !== $source && SourceStatus::NeedsReview === $source->getStatus()) {
            $pending = $source->getRecipes()->filter(fn (Recipe $r): bool => $r !== $this && $r->getNeedsReview());
            if ($pending->isEmpty()) {
                $source->setStatus(SourceStatus::Ready);
            }
        }
    }

    public function getConfidence(): ?float
    {
        return $this->confidence;
    }

    public function getExtractedBy(): ?string
    {
        return $this->extractedBy;
    }

    public function getExtractedAt(): ?\DateTimeImmutable
    {
        return $this->extractedAt;
    }

    public function markExtracted(string $model, float $confidence, bool $needsReview): void
    {
        $this->extractedBy = $model;
        $this->extractedAt = new \DateTimeImmutable();
        $this->confidence = $confidence;
        $this->needsReview = $needsReview;
    }

    /** The language the text was originally written in, when the text shown is a translation. Filled in by RecipeNormalizer. */
    #[Groups(['recipe:read'])]
    public function getTranslatedFrom(): ?Language
    {
        return null;
    }

    /**
     * The text in the other language, if it has been translated. Every flush drops a translation
     * whose text has changed since, so what is stored is current (reading it doesn't need the
     * ingredients, which matters for the library list).
     */
    public function getTranslation(): ?RecipeText
    {
        $text = null === $this->translation ? null : RecipeText::fromArray($this->translation['text']);

        return $text?->language === $this->language->other() ? $text : null;
    }

    /** Keeps a translation of the recipe as it is now; one made from an older text is ignored. */
    public function translate(RecipeText $translation, string $from): bool
    {
        $text = RecipeText::of($this);
        if ($from !== $text->hash() || $translation->language !== $this->language->other() || !$text->matches($translation)) {
            return false;
        }
        $this->translation = ['from' => $from, 'text' => $translation->toArray()];

        return true;
    }

    /** No translation yet, or it was made from a text that has changed since. */
    public function needsTranslation(): bool
    {
        return null === $this->getTranslation() || ($this->translation['from'] ?? null) !== RecipeText::of($this)->hash();
    }

    /** The recipe's text in a language: the translation when there is one, the original otherwise. */
    public function textIn(Language $language): RecipeText
    {
        $text = RecipeText::of($this);
        if ($language === $this->language) {
            return $text;
        }

        return $this->getTranslation() ?? $text;
    }

    public function titleIn(Language $language): string
    {
        return $language === $this->language ? $this->title : ($this->getTranslation()->title ?? $this->title);
    }

    /** @return list<string> */
    public function tagsIn(Language $language): array
    {
        return $language === $this->language ? $this->tags : ($this->getTranslation()->tags ?? $this->tags);
    }

    /** Before an edit is applied: see keepOriginalIfUntouched(). */
    public function rememberText(): void
    {
        $this->textBeforeEdit = RecipeText::of($this);
        $this->translationBeforeEdit = $this->getTranslation();
    }

    /**
     * Whoever reads the translation and saves the form sends the translated text back, in their
     * language. When they didn't change it (they only marked it reviewed, or changed the
     * servings), the recipe keeps its original text rather than becoming a translation of a
     * translation. When they did, their text is the recipe now, and the other language is
     * translated again from it.
     */
    public function keepOriginalIfUntouched(): void
    {
        $before = $this->textBeforeEdit;
        $translation = $this->translationBeforeEdit;
        if (null === $before || null === $translation || $this->language !== $translation->language) {
            return;
        }
        if (RecipeText::of($this)->equals($translation)) {
            $before->applyTo($this);
        }
    }

    public function getHeaviness(): ?Heaviness
    {
        return $this->heaviness;
    }

    public function setHeaviness(?Heaviness $heaviness): void
    {
        if ($heaviness !== $this->heaviness) {
            $this->heaviness = $heaviness;
            $this->markFactEdited('heaviness');
        }
    }

    public function getCourse(): ?Course
    {
        return $this->course;
    }

    public function setCourse(?Course $course): void
    {
        if ($course !== $this->course) {
            $this->course = $course;
            $this->markFactEdited('course');
        }
    }

    /** The course read for a recipe saved before courses existed (app:courses); never over one fixed by hand. */
    public function fillInCourse(Course $course): void
    {
        if (null === $this->course && !\in_array('course', $this->factsEdited, true)) {
            $this->course = $course;
        }
    }

    public function getSpice(): ?int
    {
        return $this->spice;
    }

    public function setSpice(?int $spice): void
    {
        if ($spice !== $this->spice) {
            $this->spice = $spice;
            $this->markFactEdited('spice');
        }
    }

    /** @return list<FoodGroup> */
    #[Groups(['recipe:read', 'recipe:list'])]
    public function getFoodGroups(): array
    {
        return array_map(FoodGroup::from(...), $this->foodGroupValues);
    }

    /** @param list<FoodGroup> $groups */
    #[Groups(['recipe:write'])]
    public function setFoodGroups(array $groups): void
    {
        $values = self::groupValues($groups);
        if ($values !== $this->foodGroupValues) {
            $this->foodGroupValues = $values;
            $this->markFactEdited('foodGroups');
        }
    }

    /** @return list<FoodGroup> */
    #[Groups(['recipe:read'])]
    public function getOptionalFoodGroups(): array
    {
        return array_map(FoodGroup::from(...), $this->optionalFoodGroupValues);
    }

    /** @param list<FoodGroup> $groups */
    #[Groups(['recipe:write'])]
    public function setOptionalFoodGroups(array $groups): void
    {
        $values = self::groupValues($groups);
        if ($values !== $this->optionalFoodGroupValues) {
            $this->optionalFoodGroupValues = $values;
            $this->markFactEdited('optionalFoodGroups');
        }
    }

    /** The strictest diet it suits; null while nobody knows what it contains. */
    #[Groups(['recipe:read', 'recipe:list'])]
    public function getDiet(): ?Diet
    {
        return $this->hasFoodGroups() ? Diet::of($this->getFoodGroups()) : null;
    }

    /** Whether what it contains is known (read by the model or set by hand): an empty list then means "nothing to flag". */
    public function hasFoodGroups(): bool
    {
        return null !== $this->factsFrom || \in_array('foodGroups', $this->factsEdited, true);
    }

    /** @return array<string, int|float>|null */
    public function getNutrition(): ?array
    {
        return $this->nutrition;
    }

    /** @return list<Allergen> */
    #[Groups(['recipe:read', 'recipe:list'])]
    public function getAllergens(): array
    {
        return array_map(Allergen::from(...), $this->allergenValues);
    }

    /** @return list<Allergen> */
    #[Groups(['recipe:read'])]
    public function getOptionalAllergens(): array
    {
        return array_map(Allergen::from(...), $this->optionalAllergenValues);
    }

    /** Whether every line the dish needs has a described food, so an allergen missing from `allergens` is known to be missing. */
    #[Groups(['recipe:read', 'recipe:list'])]
    public function isAllergensComplete(): bool
    {
        return $this->allergensComplete;
    }

    /**
     * What the lines' foods say about the dish (App\Food\RecipeWeigher).
     *
     * @param array<string, int|float>|null $nutrition
     * @param list<Allergen>                $allergens
     * @param list<Allergen>                $optionalAllergens
     */
    public function applyIngredientFacts(?array $nutrition, array $allergens, array $optionalAllergens, bool $allergensComplete): void
    {
        $this->allergensComplete = $allergensComplete;
        $this->nutrition = $nutrition;
        $this->allergenValues = array_map(static fn (Allergen $a): string => $a->value, $allergens);
        $this->optionalAllergenValues = array_map(static fn (Allergen $a): string => $a->value, $optionalAllergens);
    }

    /** @return list<string> */
    public function getFactsEdited(): array
    {
        return $this->factsEdited;
    }

    /**
     * What the facts were read for: what is read (FACTS_VERSION; raising it has every recipe read
     * again by app:annotate), from the title and ingredient lines (steps hardly change them).
     */
    public function factsFingerprint(): string
    {
        $ingredients = array_map(
            static fn (RecipeIngredient $i): array => [$i->getRawText(), $i->isOptional()],
            array_values($this->ingredients->toArray()),
        );

        return hash('xxh128', json_encode([self::FACTS_VERSION, $this->title, $ingredients], \JSON_THROW_ON_ERROR | \JSON_UNESCAPED_UNICODE));
    }

    /** Never read, or read from a title or ingredients that have changed since; and something is left to fill in (a fact, or the lines' weights). */
    public function needsFacts(): bool
    {
        return $this->factsFrom !== $this->factsFingerprint() && (\count(array_diff(self::FACTS, $this->factsEdited)) > 0 || !$this->ingredients->isEmpty());
    }

    /** Read by the model from the title and ingredients it has now. */
    public function factsAreCurrent(): bool
    {
        return $this->factsFrom === $this->factsFingerprint();
    }

    /**
     * The facts as a pack bundle had them (App\Library\Bundle): those fixed by hand, and whether
     * the model had read them from this very text, so they aren't read again.
     *
     * @param list<string> $edited
     */
    public function restoreFacts(array $edited, bool $read): void
    {
        $this->factsEdited = array_values(array_intersect(self::FACTS, $edited));
        $this->factsFrom = $read ? $this->factsFingerprint() : null;
    }

    /** A translation of the recipe as it is now, from a pack bundle; false when it doesn't line up. */
    public function restoreTranslation(RecipeText $translation): bool
    {
        return $this->translate($translation, RecipeText::of($this)->hash());
    }

    /** What the model read from the recipe as it is now (one read from an older text is ignored), except the facts fixed by hand. */
    public function applyFacts(RecipeFacts $facts, string $from): bool
    {
        if ($from !== $this->factsFingerprint()) {
            return false;
        }
        $edited = fn (string $fact): bool => \in_array($fact, $this->factsEdited, true);
        if (!$edited('heaviness')) {
            $this->heaviness = $facts->heaviness;
        }
        if (!$edited('spice')) {
            $this->spice = $facts->spice;
        }
        if (!$edited('course') && null !== $facts->course) {
            $this->course = $facts->course;
        }
        if (!$edited('foodGroups')) {
            $this->foodGroupValues = self::groupValues($facts->foodGroups);
        }
        if (!$edited('optionalFoodGroups')) {
            // Whatever the dish needs anyway isn't brought by its optional ingredients.
            $this->optionalFoodGroupValues = array_values(array_diff(self::groupValues($facts->optionalFoodGroups), $this->foodGroupValues));
        }
        // Lines typed by hand: what they are, so they reach the shopping list and the food catalog.
        foreach ($this->ingredients as $line) {
            $read = $facts->lines[$line->getPosition()] ?? null;
            if (null !== $read && null !== $read['key']) {
                $line->fillIn($read['key'], $read['name'], $read['quantity'], $read['unit']);
            }
        }
        $this->factsFrom = $from;

        return true;
    }

    private function markFactEdited(string $fact): void
    {
        if (!\in_array($fact, $this->factsEdited, true)) {
            $this->factsEdited[] = $fact;
        }
    }

    /**
     * @param iterable<mixed> $groups
     *
     * @return list<string>
     */
    private static function groupValues(iterable $groups): array
    {
        return array_map(static fn (FoodGroup $g): string => $g->value, FoodGroup::listFrom($groups));
    }

    public function getSearchText(): string
    {
        return $this->searchText;
    }

    public function getCreatedAt(): \DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getUpdatedAt(): \DateTimeImmutable
    {
        return $this->updatedAt;
    }

    /**
     * Runs on every flush (also for changes made only to ingredients, which don't make the
     * recipe itself dirty), so neither the translation nor the search index can go stale.
     */
    #[ORM\PreFlush]
    public function refreshSearchText(): void
    {
        if (null !== $this->translation && $this->needsTranslation()) {
            $this->translation = null;
        }
        $translation = $this->getTranslation();

        // Both languages: whoever searches finds the recipe in theirs.
        $searchText = SearchText::normalize(implode(' ', [
            $this->title,
            ...$this->tags,
            ...array_map(static fn (RecipeIngredient $i): string => $i->getRawText(), $this->ingredients->toArray()),
            ...(null === $translation ? [] : [$translation->title, ...$translation->tags, ...array_column($translation->ingredients, 'rawText')]),
        ]));

        if ($searchText !== $this->searchText) {
            $this->searchText = $searchText;
        }
    }

    #[ORM\PreUpdate]
    public function touch(): void
    {
        $this->updatedAt = new \DateTimeImmutable();
    }
}
