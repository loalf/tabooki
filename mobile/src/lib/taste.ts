import type { TFunction } from 'i18next';

import type { RecipeSummary } from '@/api/library';
import { FOOD_GROUPS } from '@/lib/facts';

/** From the web app (frontend/src/lib/taste.ts): only what the recipe screens need. */
export type TasteConflict = NonNullable<RecipeSummary['tasteConflicts']>[number];
export type NotesFit = NonNullable<RecipeSummary['notesFit']>;

const lang = (language: string): 'es' | 'en' => (language.startsWith('en') ? 'en' : 'es');

/** "Alergia: pescado", "Lleva queso", "No es vegetariana": why a recipe doesn't fit. */
export function conflictText(conflict: TasteConflict, t: TFunction, language: string): string {
  const what =
    conflict.kind === 'group' && conflict.value && (FOOD_GROUPS as string[]).includes(conflict.value)
      ? t(`recipe.facts.group.${conflict.value}`)
      : conflict.kind === 'allergen' && conflict.value
        ? t(`recipe.allergen.${conflict.value}`)
        : (conflict.name?.[lang(language)] ?? '');
  switch (conflict.kind) {
    case 'diet':
      return t(`taste.conflict.diet.${conflict.value}`);
    case 'unknown':
      return t('taste.conflict.unknown');
    default:
      return conflict.strength === 'never' ? t('taste.conflict.never', { what }) : t('taste.conflict.avoid', { what });
  }
}

/** The firmest conflict, said in words; null when the recipe fits (or the household hasn't said). */
export function misfit(conflicts: TasteConflict[] | null | undefined, t: TFunction, language: string): { text: string; firm: boolean } | null {
  const first = conflicts?.[0];
  return first ? { text: conflictText(first, t, language), firm: first.strength === 'never' } : null;
}

/** The notes' reason in the reader's language ("Laboriosa para entre semana"). */
export function notesReason(fit: NotesFit | null | undefined, language: string): string | null {
  return fit?.reason?.[lang(language)] ?? null;
}
