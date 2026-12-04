<?php

declare(strict_types=1);

namespace App\ApiResource;

/** A recipe in a pack's list, as a household sees it. */
final readonly class PackRecipeView
{
    public function __construct(
        public string $id,
        public string $title,
        public ?string $thumbnail,
        public ?int $totalMinutes,
        public ?int $kcal,
        /** The household hid it: it isn't in its library, and later syncs leave it out. */
        public bool $hidden,
    ) {
    }
}
