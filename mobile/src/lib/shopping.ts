import { onlineManager } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import {
  Carrot,
  Croissant,
  CupSoda,
  Fish,
  FlaskConical,
  type LucideIcon,
  Milk,
  Package,
  ShoppingBag,
  Snowflake,
} from 'lucide-react-native';
import { useSyncExternalStore } from 'react';

import { type MealPlan, type MealPlanEntry, useMealPlan } from '@/api/plan';
import type { Aisle, Amount, ShoppingItem } from '@/api/shopping';

import { addDays, mondayOf, today } from './week';

export const AISLE_ICON: Record<Aisle, LucideIcon> = {
  produce: Carrot,
  meat_fish: Fish,
  dairy_eggs: Milk,
  bakery: Croissant,
  pantry: Package,
  spices: FlaskConical,
  frozen: Snowflake,
  drinks: CupSoda,
  other: ShoppingBag,
};

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };

/** "600 g", "2 latas", "1½" (half an onion for one meal). */
export function formatAmount(amount: Amount, t: TFunction, locale: string): string {
  const whole = Math.floor(amount.quantity);
  const fraction = FRACTIONS[String(Math.round((amount.quantity - whole) * 100) / 100)];
  const n = fraction && (amount.unit === null || !['g', 'kg', 'ml', 'l'].includes(amount.unit))
    ? `${whole > 0 ? whole : ''}${fraction}`
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount.quantity);
  if (amount.unit === null) return n;
  if (['g', 'kg', 'ml', 'l'].includes(amount.unit)) return `${n} ${amount.unit}`;
  return t(`shopping.unit.${amount.unit}`, { count: amount.quantity, n });
}

export function formatAmounts(amounts: Amount[] | undefined, t: TFunction, locale: string): string {
  return (amounts ?? []).map((a) => formatAmount(a, t, locale)).join(' + ');
}

/** "Cebolla": names come as the recipe has them, often lower case. */
export function capitalize(s: string, locale: string): string {
  return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
}

/** What's to buy: the list without what's always at home (that's "Antes de salir"); things added by hand count. */
export function toBuy(items: ShoppingItem[]): ShoppingItem[] {
  return items.filter((i) => !i.staple || i.manual);
}

/** Day, then lunch before dinner. */
export const mealOrder = (e: MealPlanEntry) => `${e.date}${e.slot === 'lunch' ? 0 : 1}`;

/** Meals of the week with a dish, in order. */
export function plannedMeals(plan: MealPlan | null | undefined) {
  return (plan?.entries ?? []).filter((e) => e.recipe).sort((a, b) => mealOrder(a).localeCompare(mealOrder(b)));
}

/**
 * The week Compra shows: this week's menu, or next week's once nothing is left to cook this week
 * and next week is planned (shopping on Sunday for the week ahead). Hoy's summary follows it too.
 */
export function useShoppingWeek() {
  const thisWeek = mondayOf(today());
  const nextWeek = addDays(thisWeek, 7);
  const current = useMealPlan(thisWeek);
  const next = useMealPlan(nextWeek);
  const now = today();
  const leftThisWeek = plannedMeals(current.data).some((e) => e.date! >= now);
  const useNext = !current.isPending && !leftThisWeek && Boolean(next.data);
  return {
    week: useNext ? nextWeek : thisWeek,
    which: useNext ? ('next' as const) : ('this' as const),
    plan: useNext ? next.data : current.data,
    pending: current.isPending || (!leftThisWeek && next.isPending),
  };
}

/** Whether the phone is online, as the queries see it (fed by expo-network in the root layout). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );
}
