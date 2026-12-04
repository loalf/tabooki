import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { Me } from './me';
import type { components } from './schema';

type Schemas = components['schemas'];
// The API always sends these: the spec leaves constructor properties optional.
export type PackRecipe = Required<Schemas['PackRecipeView']>;
/** A recipe pack (docs/RECIPE-PACKS.md): recipes Tabooki chooses and keeps up to date. */
export type Pack = Omit<Schemas['Pack'], 'recipes'> & { recipes?: PackRecipe[] | null };

const keys = {
  packs: ['packs'] as const,
  pack: (id: string) => ['packs', id] as const,
};

/** Every pack a household can add, those in the reader's language first. */
export function usePacks(enabled = true) {
  return useQuery({
    queryKey: keys.packs,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/packs');
      if (!data) throw new ApiError(response.status);
      return data as Pack[];
    },
    enabled,
  });
}

/** One pack, with its recipes and which of them the household hid. */
export function usePack(id: string) {
  return useQuery({
    queryKey: keys.pack(id),
    queryFn: async () => {
      const { data, response } = await api.GET('/api/packs/{id}', { params: { path: { id } } });
      if (!data) throw new ApiError(response.status);
      return data as Pack;
    },
  });
}

/**
 * Adding or leaving a pack, hiding one of its recipes: the library, the menus (a recipe that
 * leaves the library leaves them from today on), the shopping lists and the packs all change.
 */
async function refreshAfterPacks(queryClient: ReturnType<typeof useQueryClient>, hidden?: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.packs }),
    // A recipe just hidden has no "more like this" (it isn't in the library): its screen is closing.
    queryClient.invalidateQueries({ queryKey: ['recipes'], predicate: (q) => !(hidden && q.queryKey[1] === 'similar' && q.queryKey[2] === hidden) }),
    queryClient.invalidateQueries({ queryKey: ['recipe-tags'] }),
    queryClient.invalidateQueries({ queryKey: ['me'] }),
    queryClient.invalidateQueries({ queryKey: ['meal-plans'] }),
    queryClient.invalidateQueries({ queryKey: ['shopping'] }),
  ]);
}

/** Adds packs to the library, one after the other (the picker can choose several). */
export function useAddPacks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        const { response } = await api.POST('/api/packs/{id}/subscription', { params: { path: { id } } });
        if (!response.ok) throw new ApiError(response.status);
      }
    },
    // Adding one ends the offer (the API says so too): known now, so nothing sends back to the picker.
    onSuccess: () => queryClient.setQueryData<Me>(['me'], (me) => (me ? { ...me, offerPacks: false } : me)),
    onSettled: () => refreshAfterPacks(queryClient),
  });
}

export function useLeavePack() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { response } = await api.DELETE('/api/packs/{id}/subscription', { params: { path: { id } } });
      if (!response.ok) throw new ApiError(response.status);
    },
    onSettled: () => refreshAfterPacks(queryClient),
  });
}

/** Hide a pack recipe from the library (and from the menus from today on), or bring it back. */
export function useHidePackRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ recipe, hidden }: { recipe: string; hidden: boolean }) => {
      const { response } = await api.POST('/api/recipes/{id}/library', { params: { path: { id: recipe } }, body: { hidden } });
      if (!response.ok) throw new ApiError(response.status);
    },
    onSettled: (_data, _error, { recipe, hidden }) => refreshAfterPacks(queryClient, hidden ? recipe : undefined),
  });
}

export type ReportKind = 'amount' | 'ingredient' | 'step' | 'photo' | 'other';

/** "Avisar de un error": what is wrong with a pack recipe, for Tabooki to fix it for everyone. */
export function useReportPackRecipe() {
  return useMutation({
    mutationFn: async ({ recipe, kind, text }: { recipe: string; kind: ReportKind; text: string }) => {
      const { response } = await api.POST('/api/recipes/{id}/report', { params: { path: { id: recipe } }, body: { kind, text: text.trim() || null } });
      if (!response.ok) throw new ApiError(response.status);
    },
  });
}

/** "Prefiero empezar de cero": the packs aren't offered again after the first sign-in. */
export function useSkipPacks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const current = queryClient.getQueryData<Me>(['me']);
      if (!current) throw new ApiError(401);
      const { data, response } = await api.PATCH('/api/me', {
        body: { displayName: current.displayName, locale: current.locale, offerPacks: false },
        headers: { 'Content-Type': 'application/merge-patch+json' },
      });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    onSuccess: (me: Me) => queryClient.setQueryData(['me'], me),
  });
}
