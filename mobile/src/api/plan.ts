import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { addDays, mondayOf, today } from '@/lib/week';

import { api, ApiError } from './client';
import type { components } from './schema';

type Schemas = components['schemas'];
export type MealPlan = Schemas['MealPlan-meal_plan.read_recipe.list'];
export type MealPlanEntry = Schemas['MealPlanEntry-meal_plan.read_recipe.list'];
export type PlannedRecipe = NonNullable<MealPlanEntry['recipe']>;
export type Slot = 'lunch' | 'dinner';

export const planKeys = {
  all: ['meal-plans'] as const,
  week: (week: string) => ['meal-plans', 'week', week] as const,
};

/** The plan of the week starting on `week` (a Monday, YYYY-MM-DD), or null if it isn't planned yet. */
export function useMealPlan(week: string) {
  return useQuery({
    queryKey: planKeys.week(week),
    queryFn: async (): Promise<MealPlan | null> => {
      const { data, response } = await api.GET('/api/meal-plans', { params: { query: { week } } });
      if (!data) throw new ApiError(response.status);
      return data[0] ?? null;
    },
  });
}

/** Rate a meal, say it wasn't cooked, lock it… The answer is the whole week: it goes straight in the cache. */
export function useUpdateMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ planId, ...body }: { planId: string } & Schemas['MealPlan.MealPlanEntryAction']) => {
      const { data, response } = await api.POST('/api/meal-plans/{id}/entries/update', { params: { path: { id: planId } }, body });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onSuccess: (plan) => {
      if (plan.weekStart) queryClient.setQueryData(planKeys.week(plan.weekStart), plan);
    },
  });
}

/** Add a meal to a day of a planned week (then set its recipe with useUpdateMeal). */
export function useAddMeal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ planId, ...body }: { planId: string; date: string; slot: Slot; servings?: number }) => {
      const { data, response } = await api.POST('/api/meal-plans/{id}/entries', { params: { path: { id: planId } }, body });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onSuccess: (plan) => {
      if (plan.weekStart) queryClient.setQueryData(planKeys.week(plan.weekStart), plan);
    },
  });
}

/**
 * When each recipe is next on the menu, from today on, this week or next (the weeks Hoy already
 * loads): recipe id → date. Leftovers days don't count: that's not cooking it.
 */
export function useOnMenu(): ReadonlyMap<string, string> {
  const now = today();
  const thisWeek = mondayOf(now);
  const current = useMealPlan(thisWeek);
  const next = useMealPlan(addDays(thisWeek, 7));
  return useMemo(() => {
    const dates = new Map<string, string>();
    for (const entry of [...(current.data?.entries ?? []), ...(next.data?.entries ?? [])]) {
      const id = entry.recipe?.id;
      if (!id || !entry.date || entry.date < now || entry.leftoverOfId) continue;
      const known = dates.get(id);
      if (!known || entry.date < known) dates.set(id, entry.date);
    }
    return dates;
  }, [current.data, next.data, now]);
}
