<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a recipe in a household's library came from. */
enum LibraryOrigin: string
{
    /** Saved or typed by the household: it owns the recipe. */
    case Own = 'own';

    /** Came with a recipe pack the household added: Tabooki owns it (docs/RECIPE-PACKS.md). */
    case Pack = 'pack';
}
