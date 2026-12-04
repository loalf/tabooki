<?php

declare(strict_types=1);

namespace App\Enum;

/** Whether a recipe shows in a household's library. */
enum LibraryEntryState: string
{
    case Visible = 'visible';

    /** A pack recipe the household hid: later syncs of the pack leave it hidden. */
    case Hidden = 'hidden';

    /** A pack recipe whose link the household also saved itself: its own copy shows instead. */
    case Shadowed = 'shadowed';
}
