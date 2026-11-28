import { useQuery } from '@tanstack/react-query';

import { api, ApiError } from './client';

/** A week's shopping list, for the summary on Hoy (no live refresh). */
export function useShoppingList(week: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ['shopping', week],
    enabled,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/shopping-lists/{week}', { params: { path: { week } } });
      if (!data) throw new ApiError(response.status);
      return data;
    },
  });
}
