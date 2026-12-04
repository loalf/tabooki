<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;
use ApiPlatform\Metadata\ApiResource;
use ApiPlatform\Metadata\Delete;
use ApiPlatform\Metadata\Get;
use ApiPlatform\Metadata\GetCollection;
use ApiPlatform\Metadata\Patch;
use ApiPlatform\Metadata\Post;
use App\Dto\Admin\AdminLinksInput;
use App\Dto\Admin\AdminOrderInput;
use App\Dto\Admin\AdminPackInput;
use App\Dto\Admin\AdminRetireInput;
use App\Dto\Admin\AdminSelectionInput;
use App\State\Admin\AdminPackImportProcessor;
use App\State\Admin\AdminPackProcessor;
use App\State\Admin\AdminPackProvider;

/**
 * A recipe pack in the back office (docs/RECIPE-PACKS.md): its details, its recipes with where
 * each stands, and what the next publish sends. Actions on one of its recipes answer the pack
 * again, so the screen shows the result.
 */
#[ApiResource(
    shortName: 'AdminPack',
    operations: [
        new GetCollection(uriTemplate: '/admin/packs', paginationEnabled: false, description: 'Every pack, in the order the app lists them.'),
        new Get(uriTemplate: '/admin/packs/{id}', description: 'One pack, with its recipes and what is waiting to be published.'),
        new Post(uriTemplate: '/admin/packs', input: AdminPackInput::class, processor: AdminPackProcessor::class, name: 'admin_pack_create', description: 'A new pack, as a draft.'),
        new Patch(uriTemplate: '/admin/packs/{id}', input: AdminPackInput::class, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_update'),
        new Post(uriTemplate: '/admin/packs/order', status: 204, input: AdminOrderInput::class, output: false, processor: AdminPackProcessor::class, name: 'admin_pack_order', description: 'The order the app lists packs in.'),
        new Post(status: 200,
            uriTemplate: '/admin/packs/{id}/cover',
            inputFormats: ['multipart' => ['multipart/form-data']],
            input: false,
            read: false,
            deserialize: false,
            processor: AdminPackProcessor::class,
            name: 'admin_pack_cover',
            description: 'The cover, as a "file" field (JPEG, PNG or WebP, up to 5 MB).',
        ),
        new Post(status: 200,
            uriTemplate: '/admin/packs/import',
            inputFormats: ['multipart' => ['multipart/form-data']],
            input: false,
            output: AdminImportResult::class,
            read: false,
            deserialize: false,
            processor: AdminPackImportProcessor::class,
            name: 'admin_pack_import',
            description: 'A pack bundle (a "file" field, made by /export) as a new draft pack: its recipes come checked or waiting for a look, as they were.',
        ),
        new Post(status: 200,
            uriTemplate: '/admin/packs/{id}/import',
            inputFormats: ['multipart' => ['multipart/form-data']],
            input: false,
            output: AdminImportResult::class,
            read: false,
            deserialize: false,
            processor: AdminPackImportProcessor::class,
            name: 'admin_pack_import_into',
            description: 'Update the pack from a bundle (a "file" field): new and changed recipes, and those it no longer has, wait for the next publish.',
        ),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/links', input: AdminLinksInput::class, output: AdminLinksResult::class, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_links', description: 'Add links: each goes through extraction, then waits to be checked.'),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/recipes/order', input: AdminOrderInput::class, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_recipes_order'),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/ready', input: AdminSelectionInput::class, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_ready', description: 'Mark the chosen recipes waiting for review as checked: the next publish sends them. Others are left as they are.'),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/publish', input: false, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_publish', description: 'Send what is waiting (ready recipes, fixes, retirements) to every household that has the pack.'),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/discard', input: false, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_discard', description: 'Drop what is waiting: ready recipes go back to review, fixes and retirements are forgotten.'),
        new Post(status: 200, uriTemplate: '/admin/packs/{id}/retire', input: false, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_retire', description: 'The whole pack leaves every library, and menus from today on.'),
        new Post(status: 200, uriTemplate: '/admin/pack-recipes/{id}/ready', input: false, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_recipe_ready', description: 'Checked: the next publish sends it.'),
        new Post(status: 200, uriTemplate: '/admin/pack-recipes/{id}/retire', input: AdminRetireInput::class, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_recipe_retire', description: 'Retire a published recipe with the next publish, or keep it after all.'),
        new Post(status: 200, uriTemplate: '/admin/pack-recipes/{id}/extract', input: false, read: false, processor: AdminPackProcessor::class, name: 'admin_pack_recipe_extract', description: 'Extract an unpublished recipe again from its link.'),
        new Delete(uriTemplate: '/admin/pack-recipes/{id}', read: false, processor: AdminPackProcessor::class, name: 'admin_pack_recipe_delete', description: 'Take a recipe that was never published out of the pack.'),
    ],
    security: "is_granted('ROLE_ADMIN')",
    provider: AdminPackProvider::class,
)]
final class AdminPack
{
    #[ApiProperty(identifier: true)]
    public string $id = '';

    public string $title = '';

    public string $description = '';

    public string $language = 'es';

    public ?string $cover = null;

    public int $position = 0;

    /** draft, published or retired. */
    public string $status = 'draft';

    /** Published recipes: what households have of it. */
    public int $recipeCount = 0;

    /** Households that have added it. */
    public int $households = 0;

    /** Recipes waiting for the next publish (ready, corrected, retiring). */
    public int $changes = 0;

    public ?\DateTimeImmutable $publishedAt = null;

    /** @var list<AdminPackRecipe>|null only when one pack is read */
    public ?array $recipes = null;

    public ?AdminPendingChanges $pending = null;
}
