import type { MealPlan } from '@/api/plan';
import { dishesOf } from '@/lib/meal';

/**
 * Calories per person on a day: the planned dishes' kcal per serving, added up. Null when a dish
 * has no figures, so the number is never a silent underestimate (FEATURES.md 3.0 C).
 */
export function dayKcal(plan: MealPlan | null | undefined, day: string): number | null {
  // Both dishes of a two-dish meal.
  const recipes = (plan?.entries ?? []).filter((e) => e.date === day).flatMap(dishesOf);
  if (!recipes.length || recipes.some((r) => r.nutrition?.kcal == null)) return null;
  return recipes.reduce((sum, r) => sum + r.nutrition!.kcal, 0);
}

/**
 * The week's average per person, over the days with both meals planned and known: a meal eaten
 * out is unknown, not zero, so that day is left out of the average.
 */
export function weekKcal(plan: MealPlan, days: string[]): { average: number | null; perDay: { date: string; kcal: number | null; complete: boolean }[] } {
  const perDay = days.map((date) => {
    const meals = (plan.entries ?? []).filter((e) => e.date === date);
    const kcal = dayKcal(plan, date);
    return { date, kcal, complete: kcal !== null && meals.length >= 2 };
  });
  const counted = perDay.filter((d) => d.complete);
  return { average: counted.length ? Math.round(counted.reduce((sum, d) => sum + d.kcal!, 0) / counted.length) : null, perDay };
}
