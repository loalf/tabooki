import type { TFunction } from 'i18next';

import type { RecipeSummary } from '@/api/library';
import { FOOD_GROUPS, type FoodGroup } from '@/lib/facts';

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

/** Whether what the notes say about a recipe is about this meal ("nothing fiddly on weekdays" isn't about Saturday). */
export function notesApply(fit: NotesFit, slot: 'lunch' | 'dinner', weekday: boolean): boolean {
  switch (fit.when) {
    case 'weekdays':
      return weekday;
    case 'weekends':
      return !weekday;
    case 'lunch':
    case 'dinner':
      return fit.when === slot;
    default:
      return true;
  }
}

const ANIMAL_PROTEIN: FoodGroup[] = ['red_meat', 'pork', 'poultry', 'processed_meat', 'fish', 'shellfish'];
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** A weekly limit's food groups in a few words ("Carne o pescado"), as the web's taste rules say them. */
export function groupsText(groups: FoodGroup[], t: TFunction): string {
  if (same(groups, ANIMAL_PROTEIN)) return t('taste.rule.meatOrFish');
  if (same(groups, [...ANIMAL_PROTEIN, 'egg', 'dairy', 'cheese'])) return t('taste.rule.animalProtein');
  if (same(groups, ['fish', 'shellfish'])) return t('taste.rule.fishOrShellfish');
  return groups.map((g) => t(`recipe.facts.group.${g}`)).join(', ');
}
