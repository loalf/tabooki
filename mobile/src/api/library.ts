import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

type Schemas = components['schemas'];

export type Source = Schemas['Source-source.read'];
export type Platform = NonNullable<Source['platform']>;
export type RecipeSummary = Schemas['Recipe-recipe.list'];
export type Recipe = Schemas['Recipe-recipe.read'];
export type RecipePatch = Schemas['Recipe-recipe.write.jsonMergePatch'];
export type Ingredient = Schemas['RecipeIngredient-recipe.read'];
export type IngredientInput = Schemas['RecipeIngredient-recipe.write'];

export type RecipeFilters = { q: string; tags: string[]; favorite: boolean; needsReview: boolean };
export const NO_FILTERS: RecipeFilters = { q: '', tags: [], favorite: false, needsReview: false };

const keys = {
  sources: ['sources'] as const,
  inbox: ['sources', 'inbox'] as const,
  recipes: ['recipes'] as const,
  list: (filters: RecipeFilters) => ['recipes', 'list', filters] as const,
  recipe: (id: string) => ['recipes', 'detail', id] as const,
  similar: (id: string) => ['recipes', 'similar', id] as const,
  meaning: (q: string) => ['recipes', 'meaning', q] as const,
  tags: ['recipe-tags'] as const,
};

/** A constraint violation from a 422 response (IN_PACK_LINK's names the recipe and its pack). */
export type Violation = { propertyPath: string; message: string; code?: string; payload?: { recipe?: string; pack?: { id: string; title: string } } };

export class ValidationError extends ApiError {
  readonly violations: Violation[];

  constructor(violations: Violation[]) {
    super(422, violations.map((v) => v.message).join(' '));
    this.violations = violations;
  }
}

/** Codes from App\State\CreateSourceProcessor. */
export const DUPLICATE_LINK = 'b9a3c7e2-5d1f-4c8a-9e6b-2f7d0a4c1e55';
export const INVALID_LINK = 'e4f1a2b3-6c7d-4e8f-9a0b-1c2d3e4f5a6b';
/** The link is a recipe one of the household's packs already gave it: nothing to save. */
export const IN_PACK_LINK = '7c1d9e40-2b6a-4f3e-8d15-a9c4e2f0b7d3';

function failure(response: Response, error: unknown): ApiError {
  if (response.status === 422 && error && typeof error === 'object' && 'violations' in error) {
    return new ValidationError((error as { violations: Violation[] }).violations);
  }
  return new ApiError(response.status);
}

// —— Saved links (as in the web app's api/library.ts) ——————————————————

/** Previews and extraction run in the background: poll while a link is being worked on. */
export function isWorking(source: Source): boolean {
  if (source.status === 'extracting') return true;
  const recent = source.createdAt && Date.parse(source.createdAt) > Date.now() - 10 * 60_000;
  return Boolean(recent && (source.status === 'pending' || !source.metadataFetchedAt));
}

/** Links not yet turned into a recipe, newest first. */
export function useInbox() {
  return useQuery({
    queryKey: keys.inbox,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/sources', { params: { query: { hasRecipe: false } } });
      if (!data) throw failure(response, error);
      return data;
    },
    refetchInterval: (query) => ((query.state.data ?? []).some(isWorking) ? 2500 : false),
  });
}

export function useSaveLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (url: string) => {
      const { data, error, response } = await api.POST('/api/sources', { body: { url } });
      if (!data) throw failure(response, error);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.sources }),
  });
}

/** Try extracting again, optionally from text the cook pasted (a caption, the recipe from the comments…). */
export function useExtractSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, text }: { id: string; text?: string }) => {
      const { data, error, response } = text
        ? await api.POST('/api/sources/{id}/text', { params: { path: { id } }, body: { text } })
        : await api.POST('/api/sources/{id}/extract', { params: { path: { id } } });
      if (!data) throw failure(response, error);
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.sources }),
  });
}

export function useDeleteSource() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE('/api/sources/{id}', { params: { path: { id } } });
      if (!response.ok) throw failure(response, error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.sources }),
  });
}

// —— Recipes ———————————————————————————————————————————————————

export function useRecipes(filters: RecipeFilters = NO_FILTERS) {
  return useQuery({
    queryKey: keys.list(filters),
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/recipes', {
        params: {
          query: {
            q: filters.q.trim() || undefined,
            'tags[]': filters.tags.length ? filters.tags : undefined,
            favorite: filters.favorite || undefined,
            needsReview: filters.needsReview || undefined,
          },
        },
      });
      if (!data) throw failure(response, error);
      return data;
    },
    // Keep showing the previous results while the next search loads (no flicker while typing).
    placeholderData: keepPreviousData,
  });
}

/** The recipe's link is being extracted again (POST /api/recipes/{id}/extract). */
export function isReextracting(recipe: Recipe | undefined): boolean {
  const status = recipe?.source?.status;
  return status === 'pending' || status === 'extracting';
}

export function useRecipe(id: string) {
  return useQuery({
    queryKey: keys.recipe(id),
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/recipes/{id}', { params: { path: { id } } });
      if (!data) throw failure(response, error);
      return data;
    },
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
    refetchInterval: (query) => (isReextracting(query.state.data) ? 2500 : false),
  });
}

/** Search by meaning (App\Search\RecipeSearch): closest first, only those close enough. From 3 letters. */
export function useMeaningSearch(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: keys.meaning(query),
    enabled: query.replace(/(^|\s)-\S*/g, '').trim().length >= 3,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/recipe-search', { params: { query: { q: query } } });
      if (!data) throw failure(response, error);
      return data;
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** "Más como esta": the library's recipes sharing the most with this one (App\Library\Similarity). */
export function useSimilarRecipes(id: string) {
  return useQuery({
    queryKey: keys.similar(id),
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/recipes/{id}/similar', { params: { path: { id } } });
      if (!data) throw failure(response, error);
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** Tag names in the library, most used first. */
export function useTagNames(): string[] {
  const { data = [] } = useQuery({
    queryKey: keys.tags,
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/recipe-tags');
      if (!data) throw failure(response, error);
      return data;
    },
    staleTime: 60_000,
  });
  return data.flatMap((tag) => (tag.tag ? [tag.tag] : []));
}

/** After any recipe change: lists, tag counts and the inbox (a link may have gained or lost its recipe). */
function useInvalidateLibrary() {
  const queryClient = useQueryClient();
  return (recipe?: Recipe) => {
    if (recipe?.id) queryClient.setQueryData(keys.recipe(recipe.id), recipe);
    void queryClient.invalidateQueries({ queryKey: ['recipes', 'list'] });
    void queryClient.invalidateQueries({ queryKey: keys.tags });
    void queryClient.invalidateQueries({ queryKey: keys.sources });
  };
}

/** Favorite, rating, "next menu", reviewed… Optimistic, for the quick toggles. */
export function useUpdateRecipe(id: string) {
  const invalidate = useInvalidateLibrary();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (changes: Partial<RecipePatch>) => {
      const { data, error, response } = await api.PATCH('/api/recipes/{id}', {
        params: { path: { id } },
        body: changes as RecipePatch,
        headers: { 'Content-Type': 'application/merge-patch+json' },
      });
      if (!data) throw failure(response, error);
      return data;
    },
    onMutate: async (changes) => {
      await queryClient.cancelQueries({ queryKey: keys.recipe(id) });
      const previous = queryClient.getQueryData<Recipe>(keys.recipe(id));
      if (previous && !('ingredients' in changes)) queryClient.setQueryData<Recipe>(keys.recipe(id), { ...previous, ...(changes as Partial<Recipe>) });
      // The lists too: the heart on a card, the calendar on "Hace tiempo que no las hacéis".
      queryClient.setQueriesData<RecipeSummary[]>({ queryKey: ['recipes', 'list'] }, (list) =>
        list?.map((r) => (r.id === id ? { ...r, ...(changes as Partial<RecipeSummary>) } : r)),
      );
      return { previous };
    },
    onError: (_error, _changes, context) => {
      if (context?.previous) queryClient.setQueryData(keys.recipe(id), context.previous);
    },
    onSettled: (recipe) => invalidate(recipe),
  });
}

/** Extract the recipe again from its link, with the current model; follow it through source.status. */
export function useReextractRecipe(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error, response } = await api.POST('/api/recipes/{id}/extract', { params: { path: { id } } });
      if (!data) throw failure(response, error);
      return data;
    },
    onSuccess: (recipe) => queryClient.setQueryData(keys.recipe(id), recipe),
  });
}

export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE('/api/recipes/{id}', { params: { path: { id } } });
      if (!response.ok) throw failure(response, error);
      return id;
    },
    onSuccess: (id) => {
      queryClient.removeQueries({ queryKey: keys.recipe(id) });
      void queryClient.invalidateQueries({ queryKey: keys.recipes });
      void queryClient.invalidateQueries({ queryKey: ['meal-plans'] });
    },
  });
}

// —— Helpers ———————————————————————————————————————————————————

const platformNames = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' } as const;

/** "YouTube", "Instagram"… or the site's host name for other links. */
export function platformLabel(platform: Platform | undefined, url?: string): string {
  return platform && platform !== 'web' ? platformNames[platform] : hostOf(url);
}

export function hostOf(url: string | undefined): string {
  if (!url) return '';
  const match = /^[a-z]+:\/\/([^/?#]+)/i.exec(url);
  return (match?.[1] ?? url).replace(/^(www|m)\./, '');
}
