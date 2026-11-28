import { type Href, useSegments } from 'expo-router';

/**
 * Where a recipe link goes from here: recipes open in the tab you're in (Hoy has its own
 * /receta/[id], the library /recetas/[id]), so back always returns where you were.
 */
export function useRecipeHref(): (id: string) => Href {
  const segments = useSegments() as string[];
  const inToday = segments.includes('(hoy)');
  return (id) => (inToday ? { pathname: '/receta/[id]', params: { id } } : { pathname: '/recetas/[id]', params: { id } });
}
