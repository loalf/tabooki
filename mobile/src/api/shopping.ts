import { type QueryClient, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, ApiError } from './client';
import type { components } from './schema';

type Schemas = components['schemas'];

export type ShoppingList = Schemas['ShoppingList'];
export type ShoppingItem = NonNullable<ShoppingList['items']>[number];
export type Amount = NonNullable<ShoppingItem['amounts']>[number];
export type Aisle = NonNullable<ShoppingItem['aisle']>;
export const AISLES: Aisle[] = ['produce', 'meat_fish', 'dairy_eggs', 'bakery', 'pantry', 'spices', 'frozen', 'drinks', 'other'];

/** Which list: a week (its Monday), and only some of its meals when shopping for a couple of them. */
export type ListScope = { week: string; meals?: string[] };

const mealsParam = (meals?: string[]) => (meals ? meals.join(',') : undefined);
export const shoppingKey = ({ week, meals }: ListScope) => ['shopping', week, mealsParam(meals) ?? 'all'] as const;

/**
 * A week's list. While it's on screen it refreshes every few seconds, so whoever else is shopping
 * sees what's been ticked off; not while changes are waiting to be sent, so they don't flicker
 * back. Summaries elsewhere (Hoy) pass `live: false`.
 */
export function useShoppingList(scope: ListScope, { live = true, enabled = true }: { live?: boolean; enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: shoppingKey(scope),
    enabled,
    queryFn: async () => {
      const { data, response } = await api.GET('/api/shopping-lists/{week}', {
        params: { path: { week: scope.week }, query: { meals: mealsParam(scope.meals) } },
      });
      if (!data) throw new ApiError(response.status);
      return data;
    },
    refetchInterval: (query) =>
      !live ? false : queryClient.isMutating({ mutationKey: ['shopping'] }) > 0 ? false : query.state.data?.classifying ? 2000 : 5000,
  });
}

type CheckVars = ListScope & { key: string; checked: boolean };
type AddVars = ListScope & { text: string; tempKey: string };
type RemoveVars = ListScope & { key: string };

async function unwrap(result: { data?: ShoppingList; response: Response }): Promise<ShoppingList> {
  if (!result.data) throw new ApiError(result.response.status);
  return result.data;
}

/**
 * The list's changes, registered by key (as the web app does) so a change made offline waits,
 * paused, and goes out when the phone is back online. Each shows at once and the server's answer
 * then replaces the cached list.
 */
export function registerShoppingMutations(queryClient: QueryClient) {
  const optimistic = async (scope: ListScope, change: (list: ShoppingList) => ShoppingList) => {
    await queryClient.cancelQueries({ queryKey: shoppingKey(scope) });
    queryClient.setQueryData<ShoppingList>(shoppingKey(scope), (list) => (list ? change(list) : list));
  };
  const settle = (scope: ListScope, list?: ShoppingList) => {
    if (list) queryClient.setQueryData(shoppingKey(scope), list);
    // The same week's other selections (the whole week, a couple of meals) are out of date now.
    const mine = shoppingKey(scope)[2];
    void queryClient.invalidateQueries({ queryKey: ['shopping', scope.week], predicate: (q) => q.queryKey[2] !== mine });
  };
  const query = (scope: ListScope) => ({ path: { week: scope.week }, query: { meals: mealsParam(scope.meals) } });

  queryClient.setMutationDefaults(['shopping', 'check'], {
    mutationFn: (vars: CheckVars) =>
      api.POST('/api/shopping-lists/{week}/check', { params: query(vars), body: { key: vars.key, checked: vars.checked } }).then(unwrap),
    onMutate: (vars: CheckVars) =>
      optimistic(vars, (list) => ({ ...list, items: list.items?.map((item) => (item.key === vars.key ? { ...item, checked: vars.checked } : item)) })),
    onSuccess: (list: ShoppingList, vars: CheckVars) => settle(vars, list),
  });
  queryClient.setMutationDefaults(['shopping', 'add'], {
    mutationFn: (vars: AddVars) => api.POST('/api/shopping-lists/{week}/items', { params: query(vars), body: { text: vars.text } }).then(unwrap),
    onMutate: (vars: AddVars) =>
      optimistic(vars, (list) => ({
        ...list,
        items: [
          ...(list.items ?? []),
          { key: vars.tempKey, name: vars.text, manual: true, checked: false, staple: false, sorting: false, aisle: 'other', amounts: [], recipes: [], uses: [] },
        ],
      })),
    onSuccess: (list: ShoppingList, vars: AddVars) => settle(vars, list),
  });
  queryClient.setMutationDefaults(['shopping', 'remove'], {
    mutationFn: (vars: RemoveVars) =>
      api.POST('/api/shopping-lists/{week}/items/remove', { params: query(vars), body: { key: vars.key, checked: false } }).then(unwrap),
    onMutate: (vars: RemoveVars) => optimistic(vars, (list) => ({ ...list, items: list.items?.filter((item) => item.key !== vars.key) })),
    onSuccess: (list: ShoppingList, vars: RemoveVars) => settle(vars, list),
  });
}

export function useCheckItem() {
  return useMutation<ShoppingList, Error, CheckVars>({ mutationKey: ['shopping', 'check'] });
}

export function useAddItem() {
  return useMutation<ShoppingList, Error, AddVars>({ mutationKey: ['shopping', 'add'] });
}

export function useRemoveItem() {
  return useMutation<ShoppingList, Error, RemoveVars>({ mutationKey: ['shopping', 'remove'] });
}

/** Lines ticked off (or added) here that the server hasn't had yet: offline, or on their way. */
export function useWaitingKeys(): Set<string> {
  const keys = useMutationState({
    filters: { mutationKey: ['shopping'], status: 'pending' },
    select: (mutation) => (mutation.state.variables as Partial<CheckVars & AddVars> | undefined)?.key ?? (mutation.state.variables as Partial<AddVars> | undefined)?.tempKey,
  });
  return new Set(keys.filter((k): k is string => typeof k === 'string'));
}

/** Fix where an ingredient goes, or mark it as always at home; kept for every future list. */
export function useUpdateIngredient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: string; aisle?: Aisle; staple?: boolean }) => {
      // The generated merge-patch type marks every field required; a patch sends only what changes.
      const patch = body as Schemas['Ingredient-ingredient.write.jsonMergePatch'];
      const { response } = await api.PATCH('/api/ingredients/{id}', {
        params: { path: { id } },
        body: patch,
        headers: { 'Content-Type': 'application/merge-patch+json' },
      });
      if (!response.ok) throw new ApiError(response.status);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shopping'] }),
  });
}
