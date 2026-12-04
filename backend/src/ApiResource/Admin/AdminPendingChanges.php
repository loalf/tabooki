<?php

declare(strict_types=1);

namespace App\ApiResource\Admin;

use ApiPlatform\Metadata\ApiProperty;

/** What the next publish of a pack sends to the households that have it. */
final class AdminPendingChanges
{
    public int $ready = 0;

    public int $corrected = 0;

    public int $retiring = 0;

    /** Still to check: not sent until marked ready. */
    public int $inReview = 0;

    /** Households that have the pack (that the changes reach). */
    public int $households = 0;

    /**
     * Recipes to retire that households have on their menu from today on: they are taken off.
     *
     * @var list<array{recipe: string, title: string, households: int}>
     */
    #[ApiProperty(schema: ['type' => 'array', 'items' => [
        'type' => 'object', 'required' => ['recipe', 'title', 'households'],
        'properties' => ['recipe' => ['type' => 'string'], 'title' => ['type' => 'string'], 'households' => ['type' => 'integer']],
    ]])]
    public array $planned = [];
}
