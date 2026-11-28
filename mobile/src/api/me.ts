import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

export type Me = components['schemas']['Me-me.read'];

const key = ['me'] as const;

/** Who is signed in on this phone. */
export function useMe() {
  return useQuery({
    queryKey: key,
    queryFn: async (): Promise<Me> => {
      const { data, response } = await api.GET('/api/me');
      if (!data) throw new ApiError(response.status);
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Name or language. A new language reloads everything else: recipes come in the reader's language. */
export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: Partial<Pick<Me, 'displayName' | 'locale'>>) => {
      const current = queryClient.getQueryData<Me>(key);
      if (!current) throw new ApiError(401);
      const { data, response } = await api.PATCH('/api/me', {
        body: { displayName: current.displayName, locale: current.locale, ...changes },
        headers: { 'Content-Type': 'application/merge-patch+json' },
      });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onSuccess: (me, changes) => {
      queryClient.setQueryData(key, me);
      if (changes.locale) void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== key[0] });
    },
  });
}
