import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

export type RecipeSummary = components['schemas']['Recipe-recipe.list'];

const listKey = ['recipes', 'list'] as const;

/** The whole library (the API doesn't paginate it). */
export function useRecipes() {
  return useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/recipes');
      if (!data) throw new ApiError(response.status);
      return data;
    },
  });
}

/** "Put it in the next menu": the planner places it first and plans the rest around it. */
export function useSetPlanNext() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, planNext }: { id: string; planNext: boolean }) => {
      const { data, response } = await api.PATCH('/api/recipes/{id}', {
        params: { path: { id } },
        body: { planNext } as never,
        headers: { 'Content-Type': 'application/merge-patch+json' },
      });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onMutate: async ({ id, planNext }) => {
      await queryClient.cancelQueries({ queryKey: listKey });
      const previous = queryClient.getQueryData<RecipeSummary[]>(listKey);
      queryClient.setQueryData<RecipeSummary[]>(listKey, (list) => list?.map((r) => (r.id === id ? { ...r, planNext } : r)));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(listKey, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['recipes'] }),
  });
}
