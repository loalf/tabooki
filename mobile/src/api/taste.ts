import { useMutation, useQuery } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

export type TasteProfile = components['schemas']['TasteProfile'];
export type SwapReason = 'notToday' | 'dislike' | 'tooHeavy' | 'tooLight' | 'tooLong';

/** What the household has said it likes: its rules (weekly limits…), or null before it has. */
export function useTasteProfile() {
  return useQuery({
    queryKey: ['taste-profile'],
    queryFn: async () => {
      const { data, response } = await api.GET('/api/taste-profile');
      if (response.status === 404) return null;
      if (!data) throw new ApiError(response.status);
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** "¿Por qué la cambias?": one answer after a swap, which teaches the household's likings. */
export function useSwapFeedback() {
  return useMutation({
    mutationFn: async (body: { recipe: string; reason: SwapReason; whatKind?: 'group' | 'ingredient' | 'dish'; whatValue?: string; slot: 'lunch' | 'dinner'; date: string }) => {
      const { response } = await api.POST('/api/swap-feedback', { body });
      if (!response.ok) throw new ApiError(response.status);
    },
  });
}
