<?php

declare(strict_types=1);

namespace App\Enum;

/**
 * A recipe's place in its pack. It goes Draft (its link is being extracted, or waits for a
 * look) -> Ready (checked: the next publish sends it) -> Published (in the libraries of the
 * households that have the pack) -> Retired (gone from them).
 */
enum PackRecipeStatus: string
{
    case Draft = 'draft';
    case Ready = 'ready';
    case Published = 'published';
    case Retired = 'retired';
}
