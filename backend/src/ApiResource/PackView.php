<?php

declare(strict_types=1);

namespace App\ApiResource;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Post;
use App\State\PackProvider;
use App\State\PackSubscriptionProcessor;

/**
 * A recipe pack, as households see it (docs/RECIPE-PACKS.md): recipes Tabooki chooses and keeps up
 * to date. Adding it puts its recipes in the library; they stay the pack's, so fixes and new ones
 * arrive by themselves.
 */
#[ApiResource(
    shortName: 'Pack',
    operations: [
        new GetCollection(
            uriTemplate: '/packs',
            paginationEnabled: false,
            description: 'Every pack a household can add, those in the reader\'s language first.',
        ),
        new Get(
            uriTemplate: '/packs/{id}',
            description: 'One pack, with its recipes (and which the household hid).',
        ),
        new Post(
            uriTemplate: '/packs/{id}/subscription',
            status: 204,
            description: 'Add the pack: its recipes join the library, and new ones arrive as they are published.',
            input: false,
            output: false,
            read: false,
            processor: PackSubscriptionProcessor::class,
            name: 'pack_subscribe',
        ),
        new Delete(
            uriTemplate: '/packs/{id}/subscription',
            status: 204,
            description: 'Leave the pack: its recipes leave the library, and the menus from today on. Past menus keep them.',
            output: false,
            read: false,
            processor: PackSubscriptionProcessor::class,
            name: 'pack_leave',
        ),
    ],
    security: "is_granted('ROLE_USER')",
    provider: PackProvider::class,
)]
final class PackView
{
    #[ApiProperty(identifier: true)]
    public string $id = '';

    public string $title = '';

    public string $description = '';

    /** es or en: what its recipes were written in (each is also kept in the other). */
    public string $language = 'es';

    public ?string $cover = null;

    public int $recipeCount = 0;

    /** The household has added it. */
    public bool $added = false;

    /** How many of its recipes the household hid. */
    public int $hiddenCount = 0;

    #[ApiProperty(description: 'Last published (its recipes were added or fixed).')]
    public ?\DateTimeImmutable $updatedAt = null;

    /**
     * Only when one pack is read.
     *
     * @var list<PackRecipeView>|null
     */
    public ?array $recipes = null;
}
