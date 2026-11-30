import type { MealPlanEntry, PlannedRecipe } from '@/api/plan';
import { formatNumber } from '@/lib/format';

/**
 * A planned meal is one dish, or two: a main and its side or starter (docs/FEATURES.md 3.0 A).
 * These read it as a whole wherever the app shows a meal.
 */
export function dishesOf(entry: MealPlanEntry | undefined): PlannedRecipe[] {
  return [entry?.recipe, entry?.side].filter((dish): dish is PlannedRecipe => !!dish);
}

/** "Salmón al horno + Ensalada griega". */
export function mealTitle(entry: MealPlanEntry | undefined): string | undefined {
  const dishes = dishesOf(entry);
  return dishes.length ? dishes.map((d) => d.title).join(' + ') : undefined;
}

/** Both dishes' time together; null when the first dish's is unknown. */
export function mealMinutes(entry: MealPlanEntry | undefined): number | null {
  const [first, second] = dishesOf(entry);
  if (first?.totalMinutes == null) return null;
  return first.totalMinutes + (second?.totalMinutes ?? 0);
}

/** kcal per person of both dishes; null when either has no figures, never a silent underestimate. */
export function mealKcal(entry: MealPlanEntry | undefined): number | null {
  const dishes = dishesOf(entry);
  if (!dishes.length || dishes.some((d) => d.nutrition?.kcal == null)) return null;
  return dishes.reduce((sum, d) => sum + d.nutrition!.kcal, 0);
}

/** "480 + 210 kcal", "1.032 kcal", or null. */
export function mealKcalText(entry: MealPlanEntry | undefined, language: string): string | null {
  const dishes = dishesOf(entry);
  if (!dishes.length || dishes.some((d) => d.nutrition?.kcal == null)) return null;
  return `${dishes.map((d) => formatNumber(d.nutrition!.kcal, language)).join(' + ')} kcal`;
}

/** What the second dish is ("side" or "starter"), for its label. */
export function sideRole(entry: MealPlanEntry | undefined): 'side' | 'starter' {
  return entry?.side?.course === 'starter' ? 'starter' : 'side';
}

/** "Salmón" from "Salmón al horno": a dish named short, where the two sit side by side. */
export function firstWord(title: string | null | undefined): string {
  return (title ?? '').trim().split(/\s+/)[0] ?? '';
}
