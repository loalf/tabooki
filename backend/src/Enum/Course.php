<?php

declare(strict_types=1);

namespace App\Enum;

/**
 * What a dish is in a meal ("En una comida es"): a whole meal on its own (a stew, a paella), a
 * main that wants a side (salmon, chicken), a side (a salad, a purée, rice) or a starter (a
 * soup or salad eaten before the main). The planner gives mains a side, and never plans a side
 * or a starter on its own (docs/FEATURES.md 3.0 A).
 */
enum Course: string
{
    case Complete = 'complete';
    case Main = 'main';
    case Side = 'side';
    case Starter = 'starter';

    /** Goes with a main rather than being a meal. */
    public function isAccompaniment(): bool
    {
        return self::Side === $this || self::Starter === $this;
    }
}
