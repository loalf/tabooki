import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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
