import { type Href, useSegments } from 'expo-router';

/**
 * Where a recipe link goes from here: recipes open in the tab you're in (Hoy has /receta/[id],
 * Menú /menu/receta/[id], the library /recetas/[id]), so back always returns where you were.
 */
export function useRecipeHref(): (id: string) => Href {
  const segments = useSegments() as string[];
  if (segments.includes('(hoy)')) return (id) => ({ pathname: '/receta/[id]', params: { id } });
  if (segments.includes('menu')) return (id) => ({ pathname: '/menu/receta/[id]', params: { id } });
  return (id) => ({ pathname: '/recetas/[id]', params: { id } });
}
