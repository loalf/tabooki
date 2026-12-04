import type { RecipeSummary } from '@/api/library';

/**
 * The library's filters, as in the web app (frontend/src/pages/LibraryPage.tsx). Favourites and
 * "to review" go to the API with the words; the rest is checked here on the loaded library.
 * Unknown figures, spice or allergens never pass: a filter is a promise.
 */
export type Allergen = NonNullable<RecipeSummary['allergens']>[number];
type FoodGroup = NonNullable<RecipeSummary['foodGroups']>[number];

export const ALLERGENS: Allergen[] = ['gluten', 'milk', 'eggs', 'fish', 'crustaceans', 'molluscs', 'tree_nuts', 'peanuts', 'soy', 'sesame', 'celery', 'mustard', 'sulphites', 'lupin'];
/** What the recipe's own reading says it contains backs up what its foods say. */
const ALLERGEN_GROUPS: Partial<Record<Allergen, FoodGroup[]>> = {
  gluten: ['gluten'],
  milk: ['dairy', 'cheese'],
  eggs: ['egg'],
  fish: ['fish'],
  crustaceans: ['shellfish'],
  molluscs: ['shellfish'],
  tree_nuts: ['tree_nuts'],
  peanuts: ['peanuts'],
  soy: ['soy'],
  sesame: ['sesame'],
};

export const KCAL_MAX = [400, 600, 800] as const;
export const PROTEIN_MIN = [20, 30] as const;
/** "Rápidas": on the table in half an hour. */
export const QUICK_MINUTES = 30;

export type Filters = {
  favorite: boolean;
  review: boolean;
  fits: boolean;
  quick: boolean;
  vegetarian: boolean;
  heavy: 'light' | 'hearty' | null;
  kcal: (typeof KCAL_MAX)[number] | null;
  protein: (typeof PROTEIN_MIN)[number] | null;
  spice: 'none' | 'hot' | null;
  without: Allergen[];
  tags: string[];
  /** Where the recipes came from: the household's own ('own') or one of its packs (its id). */
  origin: string | null;
};

export const NO_CHOICE: Filters = {
  favorite: false,
  review: false,
  fits: false,
  quick: false,
  vegetarian: false,
  heavy: null,
  kcal: null,
  protein: null,
  spice: null,
  without: [],
  tags: [],
  origin: null,
};

/** How many filters are on (the badge on the filter button, the sheet's title). */
export function chosenCount(f: Filters): number {
  return (
    [f.favorite, f.review, f.fits, f.quick, f.vegetarian, f.heavy, f.kcal, f.protein, f.spice, f.origin].filter((v) => v !== false && v !== null).length +
    f.without.length +
    f.tags.length
  );
}

export const fits = (r: RecipeSummary) => !r.tasteConflicts?.length && !(r.notesFit?.fit === 'poor' && r.notesFit.when === 'always');
export const quick = (r: RecipeSummary) => r.totalMinutes != null && r.totalMinutes <= QUICK_MINUTES;
export const vegetarian = (r: RecipeSummary) => r.diet === 'vegetarian' || r.diet === 'vegan';

/** The filters the API doesn't apply (it does the words, tags, favourites and "to review"). */
export function passes(r: RecipeSummary, f: Filters): boolean {
  if (f.origin === 'own' && r.fromPack) return false;
  if (f.origin !== null && f.origin !== 'own' && r.fromPack?.id !== f.origin) return false;
  if (f.fits && !fits(r)) return false;
  if (f.quick && !quick(r)) return false;
  if (f.vegetarian && !vegetarian(r)) return false;
  if (f.heavy && r.heaviness !== f.heavy) return false;
  if (f.kcal !== null && !(r.nutrition && r.nutrition.kcal <= f.kcal)) return false;
  if (f.protein !== null && !(r.nutrition && r.nutrition.protein >= f.protein)) return false;
  if (f.spice === 'none' && r.spice !== 0) return false;
  if (f.spice === 'hot' && !((r.spice ?? 0) >= 1)) return false;
  if (f.without.length) {
    if (!r.allergensComplete) return false;
    const groups = r.foodGroups ?? [];
    for (const allergen of f.without) {
      if (r.allergens?.includes(allergen)) return false;
      if (ALLERGEN_GROUPS[allergen]?.some((g) => groups.includes(g))) return false;
    }
  }
  return true;
}

export const SORTS = ['recent', 'quick', 'rating', 'az'] as const;
export type Sort = (typeof SORTS)[number];

export function sortRecipes(recipes: RecipeSummary[], sort: Sort, locale: string): RecipeSummary[] {
  if (sort === 'recent') return recipes;
  const sorted = [...recipes];
  if (sort === 'quick') sorted.sort((a, b) => (a.totalMinutes ?? Infinity) - (b.totalMinutes ?? Infinity));
  if (sort === 'rating') sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || Number(b.favorite) - Number(a.favorite));
  if (sort === 'az') sorted.sort((a, b) => a.title.localeCompare(b.title, locale));
  return sorted;
}
