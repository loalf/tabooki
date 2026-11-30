<?php

declare(strict_types=1);

namespace App\Planning;

use App\Enum\FoodGroup;
use App\Enum\Heaviness;
use App\Enum\MealType;
use App\Taste\Conflict;
use App\Taste\Strength;
use App\Taste\Taste;
use Random\Randomizer;

/**
 * The second dish for a main (docs/FEATURES.md 3.0 A): a side or a starter from the library,
 * by a weighted random pick.
 *
 * - never one the household can't eat; one it doesn't like, much less;
 * - on weekdays the two together within the time limit, while some side fits;
 * - light with a hearty main, not as filling as one;
 * - not the main's protein again (no fish with fish);
 * - pairs the household ate before and rated well come up much more, and badly rated ones much less;
 * - a side already in the week comes up less.
 */
final readonly class SidePicker
{
    /** What a dish is "about": a side sharing one with its main repeats it. */
    private const array PROTEINS = [FoodGroup::RedMeat, FoodGroup::Pork, FoodGroup::Poultry, FoodGroup::ProcessedMeat, FoodGroup::Fish, FoodGroup::Shellfish, FoodGroup::Egg];

    /**
     * @param array<string, Candidate>           $library  by id
     * @param array<string, array<string, ?int>> $pairings by main id, then side id: the rating that pair got
     */
    public function __construct(
        private array $library,
        private Taste $taste,
        private Randomizer $random,
        private array $pairings = [],
    ) {
    }

    /**
     * @param list<string> $weekSides second dishes already in the week (by id)
     * @param ?int         $limit     the weekday time limit, null on weekends
     * @param list<string> $avoid     ids not to pick (the side being swapped)
     *
     * @return array{?Candidate, list<array<string, mixed>>} the side, and why
     */
    public function pick(Candidate $main, MealType $slot, bool $weekday, ?int $limit, array $weekSides = [], array $avoid = []): array
    {
        $sides = array_values(array_filter($this->library, fn (Candidate $c): bool => !$c->isMeal()
            && $c->suits($slot)
            && !\in_array($c->id, $avoid, true)
            && [] === array_filter($this->taste->conflicts($c), static fn (Conflict $x): bool => Strength::Never === $x->strength)));
        if ([] === $sides) {
            return [null, []];
        }

        $reasons = [];
        if (null !== $limit) {
            $fits = array_values(array_filter($sides, static fn (Candidate $c): bool => null === $c->minutes || null === $main->minutes || $main->minutes + $c->minutes <= $limit));
            if ([] === $fits) {
                $reasons[] = ['code' => 'overTime'];
            } else {
                $sides = $fits;
            }
        }

        $mainProteins = array_intersect(self::values(self::PROTEINS), self::values($main->foodGroups));
        $weekCount = array_count_values($weekSides);
        $weight = function (Candidate $c) use ($main, $slot, $weekday, $mainProteins, $weekCount): float {
            $weight = $c->score([], []) * $this->taste->weight($c, $slot, $weekday);
            if ([] !== $this->taste->conflicts($c)) {
                $weight *= 0.2;
            }
            if (Heaviness::Hearty === $main->heaviness) {
                $weight *= match ($c->heaviness) {
                    Heaviness::Light => 3.0,
                    Heaviness::Hearty => 0.2,
                    default => 1.0,
                };
            }
            if ([] !== array_intersect($mainProteins, self::values($c->foodGroups))) {
                $weight *= 0.2;
            }
            $weight *= 0.3 ** ($weekCount[$c->id] ?? 0);
            $rating = $this->pairings[$main->id][$c->id] ?? null;
            if (null !== $rating) {
                $weight *= $rating >= 4 ? 4.0 : ($rating <= 2 ? 0.2 : 1.0);
            }

            return max($weight, 0.001);
        };

        $weights = array_map($weight, $sides);
        $target = $this->random->getFloat(0, array_sum($weights));
        $chosen = $sides[array_key_last($sides)];
        foreach ($sides as $i => $side) {
            $target -= $weights[$i];
            if ($target < 0) {
                $chosen = $side;
                break;
            }
        }

        $rating = $this->pairings[$main->id][$chosen->id] ?? null;
        if (null !== $rating && $rating >= 4) {
            $reasons[] = ['code' => 'paired', 'value' => $rating];
        } elseif (Heaviness::Hearty === $main->heaviness && Heaviness::Light === $chosen->heaviness) {
            $reasons[] = ['code' => 'light'];
        }

        return [$chosen, $reasons];
    }

    /**
     * @param list<FoodGroup> $groups
     *
     * @return list<string>
     */
    private static function values(array $groups): array
    {
        return array_map(static fn (FoodGroup $g): string => $g->value, $groups);
    }
}
