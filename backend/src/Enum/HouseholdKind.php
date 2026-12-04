<?php

declare(strict_types=1);

namespace App\Enum;

enum HouseholdKind: string
{
    /** People: users, a library, menus, lists. */
    case Household = 'household';

    /**
     * The household behind a recipe pack (docs/RECIPE-PACKS.md): no user belongs to it. It owns the
     * pack's sources and recipes, so extraction, translation and embedding run as for anyone, and
     * what they cost is the pack's.
     */
    case Pack = 'pack';
}
