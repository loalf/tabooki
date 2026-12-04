<?php

declare(strict_types=1);

namespace App\Library\Bundle;

/**
 * One recipe of a pack bundle (recipes/NN-name.json): its link, and the recipe made from it unless
 * it is only a link (never extracted, or its extraction failed).
 */
final readonly class BundleRecipe
{
    /** Checked by an admin: the next publish sends it. */
    public const string READY = 'ready';

    /** Extracted, still to be checked. */
    public const string REVIEW = 'review';

    /** Only the link: importing it extracts it. */
    public const string LINK = 'link';

    /**
     * @param array<string, mixed>|null                       $fields      the recipe as the API writes it (recipe:write)
     * @param array<mixed>|null                               $translation RecipeText::toArray() of the other language
     * @param list<string>                                    $factsEdited facts fixed by hand (Recipe::FACTS)
     * @param array{contents: string, extension: string}|null $thumbnail
     */
    public function __construct(
        public string $file,
        public string $state,
        public string $url,
        public ?string $title = null,
        public ?string $author = null,
        public ?string $thumbnailUrl = null,
        public ?array $thumbnail = null,
        public ?array $fields = null,
        public ?array $translation = null,
        public array $factsEdited = [],
        public ?int $factsVersion = null,
        public ?string $extractedBy = null,
        public ?float $confidence = null,
    ) {
    }

    public function hasRecipe(): bool
    {
        return null !== $this->fields;
    }
}
