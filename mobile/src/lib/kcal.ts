import type { TFunction } from 'i18next';

import type { MealPlan, Slot } from '@/api/plan';
import { formatNumber } from '@/lib/format';
import { mealKcal } from '@/lib/meal';

const SLOTS: Slot[] = ['lunch', 'dinner'];

/**
 * A meal the day's total can't include: eaten out (taken off the menu, so it has no entry) or
 * without figures (no recipe, or a dish with under half its weight known). Unknown, not zero.
 */
export type KcalGap = { slot: Slot; why: 'out' | 'unknown' };

/** Calories per person on a day: the known meals added up, and the meals that couldn't be. */
export type DayKcal = { kcal: number; gaps: KcalGap[] };

function dayParts(plan: MealPlan | null | undefined, day: string): { kcal: number; known: number; gaps: KcalGap[] } {
  let kcal = 0;
  let known = 0;
  const gaps: KcalGap[] = [];
  for (const slot of SLOTS) {
    const entry = plan?.entries?.find((e) => e.date === day && e.slot === slot);
    // Both dishes of a two-dish meal; leftovers count again on the day they're eaten.
    const meal = entry ? mealKcal(entry) : null;
    if (meal === null) gaps.push({ slot, why: entry ? 'unknown' : 'out' });
    else {
      kcal += meal;
      known++;
    }
  }
  return { kcal, known, gaps };
}

/**
 * Lunch + dinner per person on a day (FEATURES.md 3.0 C), with its gaps named so a day with a
 * meal out never shows a lower total that looks complete. Null when no meal of it is known.
 */
export function dayKcal(plan: MealPlan | null | undefined, day: string): DayKcal | null {
  const { kcal, known, gaps } = dayParts(plan, day);
  return known ? { kcal, gaps } : null;
}

/** "cena fuera", "comida sin datos". */
export function gapText(gap: KcalGap, t: TFunction, language: string): string {
  return t(`kcal.${gap.why}`, { meal: t(`meal.${gap.slot}`).toLocaleLowerCase(language) });
}

/** "≈ 1.160 kcal", or "≈ 620 kcal + cena fuera" when a meal can't be counted. */
export function dayKcalText(day: DayKcal, t: TFunction, language: string): string {
  return [`≈ ${formatNumber(day.kcal, language)} kcal`, ...day.gaps.map((g) => gapText(g, t, language))].join(' + ');
}

/**
 * The week's daily average per person, over the days whose two meals are both known: a day with
 * a meal out (or without figures) is left out, so the average isn't pulled down by what's unknown.
 */
export function weekKcal(
  plan: MealPlan,
  days: string[],
): { average: number | null; perDay: { date: string; kcal: number | null; gaps: KcalGap[]; complete: boolean }[] } {
  const perDay = days.map((date) => {
    const { kcal, known, gaps } = dayParts(plan, date);
    return { date, kcal: known ? kcal : null, gaps, complete: gaps.length === 0 };
  });
  const counted = perDay.filter((d) => d.complete);
  return { average: counted.length ? Math.round(counted.reduce((sum, d) => sum + d.kcal!, 0) / counted.length) : null, perDay };
}
