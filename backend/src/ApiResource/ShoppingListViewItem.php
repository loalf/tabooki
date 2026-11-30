<?php

declare(strict_types=1);

namespace App\ApiResource;

use ApiPlatform\Metadata\ApiProperty;

/** One line of a shopping list. */
final class ShoppingListViewItem
{
    private const array AMOUNT = [
        'type' => 'object',
        'required' => ['quantity', 'unit'],
        'properties' => [
            'quantity' => ['type' => 'number'],
            'unit' => ['type' => ['string', 'null'], 'enum' => ['g', 'kg', 'ml', 'l', 'tsp', 'tbsp', 'pinch', 'clove', 'can', 'slice', 'bunch', 'sprig', 'piece', 'pack', null]],
        ],
    ];

    /** Identifies the line for checking it off: the ingredient key, or "item:<id>". */
    public string $key = '';

    /** The catalog entry, to fix its name, aisle or staple flag (PATCH /api/ingredients/{id}). */
    #[ApiProperty(schema: ['type' => ['string', 'null'], 'format' => 'uuid'])]
    public ?string $ingredientId = null;

    /** In the viewer's language when known, else as the recipe has it. */
    public string $name = '';

    #[ApiProperty(schema: ['type' => 'string', 'enum' => ['produce', 'meat_fish', 'dairy_eggs', 'bakery', 'pantry', 'spices', 'frozen', 'drinks', 'other']])]
    public string $aisle = 'other';

    /** Usually at home already: shown apart, to check. */
    public bool $staple = false;

    /** Added by hand. */
    public bool $manual = false;

    /**
     * Rounded-up totals, one per kind of unit; empty when no recipe gives an amount.
     *
     * @var list<array{quantity: float, unit: string|null}>
     */
    #[ApiProperty(schema: ['type' => 'array', 'items' => self::AMOUNT])]
    public array $amounts = [];

    /** @var list<string> titles of the recipes that need it */
    public array $recipes = [];

    /**
     * The planned meals that need it (MealPlanEntry ids), and how much each: one meal's share,
     * rounded to halves rather than to what you can buy.
     *
     * @var list<array{entry: string, dishes: list<string>, amounts: list<array{quantity: float, unit: string|null}>}>
     */
    #[ApiProperty(schema: [
        'type' => 'array',
        'items' => [
            'type' => 'object',
            'required' => ['entry', 'dishes', 'amounts'],
            'properties' => [
                'entry' => ['type' => 'string', 'format' => 'uuid'],
                'dishes' => ['type' => 'array', 'items' => ['type' => 'string', 'format' => 'uuid'], 'description' => 'Which of the meal\'s dishes (recipe ids) use it: one, or both of a two-dish meal.'],
                'amounts' => ['type' => 'array', 'items' => self::AMOUNT],
            ],
        ],
    ])]
    public array $uses = [];

    /** New to the catalog and still being sorted into an aisle: shown apart until it is. */
    public bool $sorting = false;

    public bool $checked = false;

    /** @var list<string> what to buy instead when the shop hasn't got it, best first, in the viewer's language */
    public array $substitutes = [];
}
