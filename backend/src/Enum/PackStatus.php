<?php

declare(strict_types=1);

namespace App\Enum;

enum PackStatus: string
{
    /** Being written: households don't see it. */
    case Draft = 'draft';

    /** Households see it and can add it. */
    case Published = 'published';

    /** Gone from libraries and from menus from today on; past menus keep its recipes. */
    case Retired = 'retired';
}
