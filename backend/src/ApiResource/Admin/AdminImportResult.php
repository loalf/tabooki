<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;
use App\Library\Bundle\ImportResult;

/** What importing a pack bundle did (App\Library\Bundle\PackImporter), and the pack as it is now. */
final class AdminImportResult
{
    /** The pack as it is now, embedded (it is a resource of its own). */
    #[ApiProperty(readableLink: true)]
    public AdminPack $pack;

    public int $added = 0;

    public int $updated = 0;

    public int $corrected = 0;

    public int $retiring = 0;

    public int $unchanged = 0;

    public int $extracting = 0;

    public int $kept = 0;

    /** @var list<array{url: string, reason: string}> */
    #[ApiProperty(schema: ['type' => 'array', 'items' => [
        'type' => 'object', 'required' => ['url', 'reason'],
        'properties' => ['url' => ['type' => 'string'], 'reason' => ['type' => 'string']],
    ]])]
    public array $skipped = [];

    /** @var list<array{url: string, pack: string}> links other packs have too: households with both see the recipe twice */
    #[ApiProperty(schema: ['type' => 'array', 'items' => [
        'type' => 'object', 'required' => ['url', 'pack'],
        'properties' => ['url' => ['type' => 'string'], 'pack' => ['type' => 'string']],
    ]])]
    public array $inOtherPacks = [];

    public static function of(ImportResult $result, AdminPack $pack): self
    {
        $view = new self();
        $view->pack = $pack;
        foreach (['added', 'updated', 'corrected', 'retiring', 'unchanged', 'extracting', 'kept', 'skipped', 'inOtherPacks'] as $field) {
            $view->{$field} = $result->{$field};
        }

        return $view;
    }
}
