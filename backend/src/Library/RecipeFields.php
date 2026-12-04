<?php

declare(strict_types=1);

namespace App\Library;

use ApiPlatform\Validator\Exception\ValidationException;
use App\Entity\Recipe;
use Symfony\Component\Serializer\Normalizer\AbstractNormalizer;
use Symfony\Component\Serializer\Normalizer\DenormalizerInterface;
use Symfony\Component\Serializer\Normalizer\NormalizerInterface;
use Symfony\Component\Validator\Validator\ValidatorInterface;

/**
 * A recipe's fields as the API writes them (recipe:write, a household's PATCH): applied to a
 * recipe the way the API does, or checked against what the recipe would become. The back office
 * edits pack recipes with these, so they go through the same validation and normalization.
 */
final readonly class RecipeFields
{
    /** Not the recipe's: what a household made of it, and where it came from. */
    private const array NOT_EDITABLE = ['favorite', 'rating', 'planNext', 'householdNote', 'source', 'needsReview'];

    public function __construct(
        private NormalizerInterface $normalizer,
        private DenormalizerInterface $denormalizer,
        private ValidatorInterface $validator,
    ) {
    }

    /**
     * @param array<mixed> $fields
     *
     * @return array<string, mixed> only those an admin edits
     */
    public static function editable(array $fields): array
    {
        $editable = [];
        foreach ($fields as $key => $value) {
            if (\is_string($key) && !\in_array($key, self::NOT_EDITABLE, true)) {
                $editable[$key] = $value;
            }
        }

        return $editable;
    }

    /**
     * Writes the fields onto the recipe, as a PATCH would (not flushed).
     *
     * @param array<string, mixed> $fields
     *
     * @throws ValidationException
     */
    public function apply(Recipe $recipe, array $fields): void
    {
        $recipe->rememberText();
        $this->denormalizer->denormalize($fields, Recipe::class, 'json', $this->context([AbstractNormalizer::OBJECT_TO_POPULATE => $recipe]));
        $recipe->keepOriginalIfUntouched();
        $this->validate($recipe);
    }

    /**
     * Whether the recipe would be valid with the fields: checked on a copy, the recipe is left
     * as it is (a published one stays what households see until the next publish).
     *
     * @param array<string, mixed> $fields
     *
     * @throws ValidationException
     */
    public function check(Recipe $recipe, array $fields): void
    {
        $this->preview($recipe, $fields);
    }

    /**
     * The recipe as it would be with the fields, on a copy that isn't saved (the recipe is left as
     * it is).
     *
     * @param array<string, mixed> $fields
     *
     * @throws ValidationException
     */
    public function preview(Recipe $recipe, array $fields): Recipe
    {
        return $this->build([...$this->read($recipe), ...$fields]);
    }

    /**
     * The fields an admin edits, as the API writes them.
     *
     * @return array<string, mixed>
     */
    public function read(Recipe $recipe): array
    {
        /** @var array<string, mixed> $current */
        $current = $this->normalizer->normalize($recipe, 'json', $this->context());

        return self::editable($current);
    }

    /**
     * The fields as the recipe would store them (trimmed, in their order, with their defaults
     * filled in), so two sets compare equal when they would make the same recipe. Only the given
     * fields come back.
     *
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException
     */
    public function canonical(array $fields): array
    {
        $fields = self::editable($fields);

        return array_intersect_key($this->read($this->build($fields)), $fields);
    }

    /**
     * @param array<string, mixed> $fields
     *
     * @throws ValidationException
     */
    private function build(array $fields): Recipe
    {
        /** @var Recipe $recipe */
        $recipe = $this->denormalizer->denormalize($fields, Recipe::class, 'json', $this->context());
        $this->validate($recipe);

        return $recipe;
    }

    private function validate(Recipe $recipe): void
    {
        $violations = $this->validator->validate($recipe);
        if (\count($violations) > 0) {
            throw new ValidationException($violations);
        }
    }

    /**
     * @param array<string, mixed> $extra
     *
     * @return array<string, mixed>
     */
    private function context(array $extra = []): array
    {
        return ['groups' => ['recipe:write'], 'resource_class' => Recipe::class, ...$extra];
    }
}
