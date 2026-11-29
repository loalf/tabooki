import type { TFunction } from 'i18next';

import type { RecipeSummary } from '@/api/library';
import type { TasteImpact, TasteRules } from '@/api/taste';
import { FOOD_GROUPS, type FoodGroup } from '@/lib/facts';

/** From the web app (frontend/src/lib/taste.ts), with the v3 wording of the rules. */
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

export const ANIMAL_PROTEIN: FoodGroup[] = ['red_meat', 'pork', 'poultry', 'processed_meat', 'fish', 'shellfish'];
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** A weekly limit's food groups in a few words ("Carne o pescado"), as the web's taste rules say them. */
export function groupsText(groups: FoodGroup[], t: TFunction): string {
  if (same(groups, ANIMAL_PROTEIN)) return t('taste.rule.meatOrFish');
  if (same(groups, [...ANIMAL_PROTEIN, 'egg', 'dairy', 'cheese'])) return t('taste.rule.animalProtein');
  if (same(groups, ['fish', 'shellfish'])) return t('taste.rule.fishOrShellfish');
  return groups.map((g) => t(`recipe.facts.group.${g}`)).join(', ');
}

/** One line of "Las reglas": a rule in words, what it leaves out, and how to take it away. */
export type RuleLine = {
  id: string;
  /** What it is, for its icon and to edit it: which part of the rules, and where in its list. */
  kind: 'diet' | 'group' | 'allergen' | 'ingredient' | 'weekly' | 'lunch' | 'dinner' | 'prefer' | 'spice';
  index: number;
  text: string;
  /** "Alergia · deja fuera 3 de 24", "Hay 9 que encajan". */
  detail?: string;
  /** An allergy (or a diet): never on the menu. */
  firm?: boolean;
  /** The rules without this one. */
  without: () => TasteRules;
};

/** Below this, how many recipes fit a meal's heaviness is worth saying: the menu will repeat them. */
const FEW_MATCHING = 12;

/**
 * "v3 · Gustos de la casa": every rule, one line each ("Sin marisco", "Cenas ligeras"…), with what
 * it leaves out of the library. Lunch and dinner are a line each, so each can go on its own.
 */
export function ruleLines(rules: TasteRules, impact: TasteImpact | null | undefined, t: TFunction, language: string): RuleLine[] {
  const l = lang(language);
  const total = impact?.library ?? 0;
  const leaves = (count: number | null | undefined, firm: boolean) =>
    count ? t(firm ? 'taste.v3.leavesOutFirm' : 'taste.v3.leavesOut', { count, total }) : firm ? t('taste.v3.allergy') : undefined;
  const lines: RuleLine[] = [];

  if (rules.diet) {
    lines.push({ id: 'diet', kind: 'diet', index: 0, text: t(`taste.rule.diet.${rules.diet}`), detail: impact?.diet ? t('taste.v3.leavesOut', { count: impact.diet, total }) : undefined, firm: true, without: () => ({ ...rules, diet: null }) });
  }
  const exclusions = [
    ['group', rules.excludeGroups, impact?.excludeGroups, (r: (typeof rules.excludeGroups)[number]) => t(`recipe.facts.group.${r.group}`)],
    ['allergen', rules.excludeAllergens, impact?.excludeAllergens, (r: (typeof rules.excludeAllergens)[number]) => t(`recipe.allergen.${r.allergen}`)],
    ['ingredient', rules.excludeIngredients, impact?.excludeIngredients, (r: (typeof rules.excludeIngredients)[number]) => r.name[l]],
  ] as const;
  for (const [kind, list, removes, name] of exclusions) {
    const key = ({ group: 'excludeGroups', allergen: 'excludeAllergens', ingredient: 'excludeIngredients' } as const)[kind];
    (list as { strength: 'never' | 'avoid' }[]).forEach((rule, i) => {
      const firm = rule.strength === 'never';
      lines.push({
        id: `${kind}-${i}`,
        kind,
        index: i,
        text: t(`taste.v3.${rule.strength}`, { what: (name as (r: unknown) => string)(rule) }),
        detail: leaves(removes?.[i], firm),
        firm,
        without: () => ({ ...rules, [key]: (rules[key] as unknown[]).filter((_, j) => j !== i) }),
      });
    });
  }
  rules.weekly.forEach((rule, i) => {
    const what = groupsText(rule.groups as FoodGroup[], t);
    const text =
      rule.max != null && rule.min != null
        ? t('taste.v3.between', { what, min: rule.min, max: rule.max })
        : rule.max != null
          ? t('taste.v3.atMost', { what, count: rule.max })
          : t('taste.v3.atLeast', { what, count: rule.min ?? 0 });
    lines.push({ id: `weekly-${i}`, kind: 'weekly', index: i, text, without: () => ({ ...rules, weekly: rules.weekly.filter((_, j) => j !== i) }) });
  });
  for (const slot of ['lunch', 'dinner'] as const) {
    const heaviness = rules.mealHeaviness[slot];
    if (!heaviness) continue;
    const matching = impact?.[slot === 'lunch' ? 'lunchMatching' : 'dinnerMatching'];
    lines.push({
      id: slot,
      kind: slot,
      index: 0,
      text: t(`taste.v3.meal.${slot}.${heaviness}`),
      detail: matching != null && matching < FEW_MATCHING ? t('taste.v3.fit', { count: matching }) : undefined,
      without: () => ({ ...rules, mealHeaviness: { ...rules.mealHeaviness, [slot]: null } }),
    });
  }
  rules.prefer.forEach((rule, i) =>
    lines.push({ id: `prefer-${i}`, kind: 'prefer', index: i, text: t(`taste.rule.${rule.weight}`, { what: rule.name[l] }), without: () => ({ ...rules, prefer: rules.prefer.filter((_, j) => j !== i) }) }),
  );
  if (rules.maxSpice != null) {
    lines.push({ id: 'spice', kind: 'spice', index: 0, text: t(`taste.v3.spice.${rules.maxSpice}`), without: () => ({ ...rules, maxSpice: null }) });
  }
  return lines;
}

/** Warnings once the rules are chosen: too little left to plan a varied week. */
export function impactWarnings(impact: TasteImpact | null | undefined, t: TFunction): string[] {
  if (!impact || impact.library === 0) return [];
  const warnings: string[] = [];
  const few = (count: number) => count < 7;
  const meal = (slot: 'lunch' | 'dinner') => t(`meal.${slot}`).toLowerCase();
  if (few(impact.lunch)) warnings.push(t('taste.review.fewFor', { count: impact.lunch, meal: meal('lunch') }));
  if (few(impact.dinner)) warnings.push(t('taste.review.fewFor', { count: impact.dinner, meal: meal('dinner') }));
  // How many fit the meal's heaviness says nothing more when few are left for that meal at all.
  if (impact.lunchMatching != null && few(impact.lunchMatching) && !few(impact.lunch)) warnings.push(t('taste.review.fewMatching', { count: impact.lunchMatching, meal: meal('lunch') }));
  if (impact.dinnerMatching != null && few(impact.dinnerMatching) && !few(impact.dinner)) warnings.push(t('taste.review.fewMatching', { count: impact.dinnerMatching, meal: meal('dinner') }));
  return warnings;
}
