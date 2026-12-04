<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\Patch;
use App\State\Admin\AdminRecipeProcessor;
use App\State\Admin\AdminRecipeProvider;

/**
 * A pack recipe in the back office, next to what it was extracted from. Before households have
 * it, edits change it right away; once published, they wait in `corrections` for the next
 * publish, and households see the recipe as it is.
 */
#[ApiResource(
    shortName: 'AdminRecipe',
    operations: [
        new Get(uriTemplate: '/admin/recipes/{id}'),
        new Patch(
            uriTemplate: '/admin/recipes/{id}',
            input: false,
            deserialize: false,
            processor: AdminRecipeProcessor::class,
            name: 'admin_recipe_update',
            description: 'The fields as a household\'s PATCH /recipes/{id} sends them. A published recipe keeps them for the next publish.',
        ),
        new Delete(uriTemplate: '/admin/recipes/{id}/corrections', processor: AdminRecipeProcessor::class, name: 'admin_recipe_discard', description: 'Forget the fixes waiting for the next publish.'),
    ],
    security: "is_granted('ROLE_ADMIN')",
    provider: AdminRecipeProvider::class,
)]
final class AdminRecipe
{
    #[ApiProperty(identifier: true)]
    public string $id = '';

    public ?AdminPackRecipe $packRecipe = null;

    /** @var array{id: string, title: string} */
    #[ApiProperty(schema: ['type' => 'object', 'required' => ['id', 'title'], 'properties' => ['id' => ['type' => 'string'], 'title' => ['type' => 'string']]])]
    public array $pack = ['id' => '', 'title' => ''];

    /**
     * The recipe as households have it (as GET /recipes/{id} gives it).
     *
     * @var array<string, mixed>
     */
    #[ApiProperty(schema: ['type' => 'object'])]
    public array $recipe = [];

    /**
     * Fixes waiting for the next publish, as sent; null when there are none.
     *
     * @var array<string, mixed>|null
     */
    #[ApiProperty(schema: ['type' => ['object', 'null']])]
    public ?array $corrections = null;

    /** The caption or description of the post, as it was saved. */
    public ?string $caption = null;

    /** What the video says (automatic captions or speech recognition). */
    public ?string $transcript = null;

    public ?string $extractedBy = null;

    public ?float $confidence = null;

    public ?\DateTimeImmutable $extractedAt = null;
}
