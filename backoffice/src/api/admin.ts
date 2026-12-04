import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
export type Pack = Schemas['AdminPack']
export type PackRecipe = Schemas['AdminPackRecipe']
export type PendingChanges = Schemas['AdminPendingChanges']
export type LinksResult = Required<Schemas['AdminPack.AdminLinksResult']>
// The API always sends these properties; the spec marks those with a default as optional.
export type AdminRecipe = Omit<Required<Schemas['AdminRecipe']>, 'recipe' | 'corrections'> & {
  recipe: Recipe
  corrections: RecipeFields | null
}
export type Recipe = Schemas['Recipe-recipe.read']
export type Ingredient = Schemas['RecipeIngredient-recipe.read']
export type IngredientInput = Schemas['RecipeIngredient-recipe.write']
/** What the back office sends to change a recipe: the fields of a household's PATCH. */
export type RecipeFields = Partial<Omit<Schemas['Recipe-recipe.write'], 'ingredients'>> & { ingredients?: IngredientInput[] }
export type Report = Required<Schemas['AdminReport']>
export type Costs = Required<Schemas['AdminCosts']>
export type Admin = { id: string; email: string; name: string }

/** Where a pack recipe stands (PackRecipe::state()). */
export type RecipeState = 'extracting' | 'failed' | 'review' | 'ready' | 'published' | 'corrected' | 'retiring' | 'retired'

const keys = {
  me: ['admin', 'me'] as const,
  packs: ['admin', 'packs'] as const,
  pack: (id: string) => ['admin', 'packs', id] as const,
  recipe: (id: string) => ['admin', 'recipes', id] as const,
  reports: ['admin', 'reports'] as const,
  costs: (month: string) => ['admin', 'costs', month] as const,
}

// —— Who is signed in ————————————————————————————————————————

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api<Admin>('/api/admin/me'), retry: false, staleTime: Infinity })
}

export function useSignIn() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (credentials: { email: string; password: string }) => api<Admin>('/api/admin/login', { method: 'POST', json: credentials }),
    onSuccess: (admin) => client.setQueryData(keys.me, admin),
  })
}

export function useSignOut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<null>('/api/admin/logout', { method: 'POST' }),
    onSettled: () => client.clear(),
  })
}

// —— Packs ——————————————————————————————————————————————————

export function usePacks() {
  return useQuery({ queryKey: keys.packs, queryFn: () => api<Pack[]>('/api/admin/packs') })
}

/** One pack; checked again every few seconds while one of its links is being extracted. */
export function usePack(id: string) {
  return useQuery({
    queryKey: keys.pack(id),
    queryFn: () => api<Pack>(`/api/admin/packs/${id}`),
    refetchInterval: (query) => (query.state.data?.recipes?.some((r) => r.state === 'extracting') ? 3000 : false),
  })
}

/** Actions answer the pack as it is now: put it straight in the cache. */
function usePackAction<T>(fn: (input: T) => Promise<Pack>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (pack) => {
      client.setQueryData(keys.pack(pack.id), pack)
      void client.invalidateQueries({ queryKey: keys.packs, exact: true })
    },
  })
}

export const useCreatePack = () =>
  usePackAction((input: { title: string; language: string; description?: string }) => api<Pack>('/api/admin/packs', { method: 'POST', json: input }))

export const useUpdatePack = (id: string) =>
  usePackAction((input: { title?: string; description?: string; language?: string }) =>
    api<Pack>(`/api/admin/packs/${id}`, { method: 'PATCH', json: input, patch: true }),
  )

export const useUploadCover = (id: string) =>
  usePackAction((file: File) => {
    const form = new FormData()
    form.append('file', file)
    return api<Pack>(`/api/admin/packs/${id}/cover`, { method: 'POST', form })
  })

export const usePublish = (id: string) => usePackAction(() => api<Pack>(`/api/admin/packs/${id}/publish`, { method: 'POST' }))
export const useDiscard = (id: string) => usePackAction(() => api<Pack>(`/api/admin/packs/${id}/discard`, { method: 'POST' }))
export const useRetirePack = (id: string) => usePackAction(() => api<Pack>(`/api/admin/packs/${id}/retire`, { method: 'POST' }))
export const useOrderRecipes = (id: string) =>
  usePackAction((ids: string[]) => api<Pack>(`/api/admin/packs/${id}/recipes/order`, { method: 'POST', json: { ids } }))
export const useMarkReady = () => usePackAction((packRecipe: string) => api<Pack>(`/api/admin/pack-recipes/${packRecipe}/ready`, { method: 'POST' }))
export const useExtractAgain = () => usePackAction((packRecipe: string) => api<Pack>(`/api/admin/pack-recipes/${packRecipe}/extract`, { method: 'POST' }))
export const useRetireRecipe = () =>
  usePackAction(({ packRecipe, retire }: { packRecipe: string; retire: boolean }) =>
    api<Pack>(`/api/admin/pack-recipes/${packRecipe}/retire`, { method: 'POST', json: { retire } }),
  )

export function useDeleteRecipe(packId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (packRecipe: string) => api<null>(`/api/admin/pack-recipes/${packRecipe}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.pack(packId) }),
  })
}

export function useAddLinks(packId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (urls: string[]) => api<LinksResult>(`/api/admin/packs/${packId}/links`, { method: 'POST', json: { urls } }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.pack(packId) }),
  })
}

export function useOrderPacks() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (ids: string[]) => api<null>('/api/admin/packs/order', { method: 'POST', json: { ids } }),
    onMutate: (ids) => {
      const packs = client.getQueryData<Pack[]>(keys.packs)
      if (packs) client.setQueryData(keys.packs, ids.map((id) => packs.find((p) => p.id === id)).filter((p): p is Pack => !!p))
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.packs, exact: true }),
  })
}

// —— Recipes ————————————————————————————————————————————————

export function useAdminRecipe(id: string) {
  return useQuery({ queryKey: keys.recipe(id), queryFn: () => api<AdminRecipe>(`/api/admin/recipes/${id}`) })
}

export function useSaveRecipe(id: string, packId: string | undefined) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (fields: RecipeFields) => api<AdminRecipe>(`/api/admin/recipes/${id}`, { method: 'PATCH', json: fields, patch: true }),
    onSuccess: (recipe) => {
      client.setQueryData(keys.recipe(id), recipe)
      if (packId) void client.invalidateQueries({ queryKey: keys.pack(packId) })
    },
  })
}

export function useDiscardCorrections(id: string, packId: string | undefined) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<null>(`/api/admin/recipes/${id}/corrections`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.recipe(id) })
      if (packId) void client.invalidateQueries({ queryKey: keys.pack(packId) })
    },
  })
}

// —— Reports and costs ——————————————————————————————————————

export function useReports() {
  return useQuery({ queryKey: keys.reports, queryFn: () => api<Report[]>('/api/admin/reports'), refetchInterval: 60_000 })
}

export function useResolveReport() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<Report>(`/api/admin/reports/${id}/resolve`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.reports }),
  })
}

export function useCosts(month: string) {
  return useQuery({ queryKey: keys.costs(month), queryFn: () => api<Costs>(`/api/admin/costs?month=${month}`) })
}
