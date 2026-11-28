import { Check, ChevronDown, ChevronUp, ShoppingBasket } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MealPlan, MealPlanEntry } from '@/api/plan';
import type { ShoppingList } from '@/api/shopping';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { formatDayLong } from '@/lib/format';
import { capitalize, plannedMeals, toBuy } from '@/lib/shopping';
import { today } from '@/lib/week';
import { colors, fonts } from '@/theme';

/** The meals of a preset: the whole week (null), from today on, or today. */
export function presetMeals(plan: MealPlan | null | undefined, preset: 'all' | 'fromToday' | 'today'): string[] | null {
  if (preset === 'all') return null;
  const now = today();
  return plannedMeals(plan)
    .filter((e) => (preset === 'today' ? e.date === now : e.date! >= now))
    .map((e) => e.id!);
}

export const sameMeals = (a: string[] | null, b: string[] | null): boolean => (a === null || b === null ? a === b : a.length === b.length && a.every((id) => b.includes(id)));

/**
 * "v3 · Compra · elegir comidas": which meals you're shopping for. Day by day, each meal says how
 * many things it needs; the days gone by are folded away. The list then shows only what they need.
 */
export function MealsSheet({
  open,
  plan,
  list,
  selected,
  onClose,
  onApply,
}: {
  open: boolean;
  plan: MealPlan | null | undefined;
  /** The whole week's list, to count what each meal needs. */
  list: ShoppingList | undefined;
  selected: string[] | null;
  onClose: () => void;
  onApply: (meals: string[] | null) => void;
}) {
  const { t } = useTranslation();
  // A draft, so the sheet can be closed without changing anything. Starts from what's chosen.
  const [draft, setDraft] = useState<string[] | null>(selected);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(selected);
  }
  const [showPast, setShowPast] = useState(false);

  const meals = plannedMeals(plan);
  const all = meals.map((e) => e.id!);
  const chosen = draft ?? all;
  const items = toBuy(list?.items ?? []).filter((i) => !i.manual);
  const needs = (ids: string[]) => items.filter((i) => i.uses?.some((u) => ids.includes(u.entry))).length;
  const now = today();
  const days = [...new Set(meals.map((e) => e.date!))];
  const past = days.filter((d) => d < now);
  const coming = days.filter((d) => d >= now);
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setDraft(next.length === all.length ? null : next);
  };
  const presets = (['all', 'fromToday', 'today'] as const).map((preset) => ({ preset, meals: presetMeals(plan, preset) }));

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={t('common.close')}
      footer={
        <Button
          label={chosen.length ? t('shopping.picker.see', { things: t('shopping.picker.things', { count: needs(chosen) }), meals: t('shopping.para.count', { count: chosen.length }) }) : t('shopping.picker.none')}
          icon={ShoppingBasket}
          disabled={chosen.length === 0}
          onPress={() => onApply(draft)}
        />
      }>
      <View style={{ gap: 2 }}>
        <Text style={styles.title}>{t('shopping.picker.title')}</Text>
        <Text style={styles.sub}>{t('shopping.picker.sub')}</Text>
      </View>
      <View style={styles.presets}>
        {presets.map(({ preset, meals: ids }) =>
          ids && ids.length === 0 ? null : (
            <Pressable key={preset} onPress={() => setDraft(ids)} style={[styles.preset, sameMeals(draft, ids) && styles.presetOn]} accessibilityRole="button" accessibilityState={{ selected: sameMeals(draft, ids) }}>
              <Text style={[styles.presetText, sameMeals(draft, ids) && { color: colors.onAction }]}>{t(`shopping.picker.${preset}`)}</Text>
            </Pressable>
          ),
        )}
      </View>
      {(showPast ? days : coming).map((date) => (
        <Day key={date} date={date} meals={meals.filter((e) => e.date === date)} chosen={chosen} needs={needs} onToggle={toggle} />
      ))}
      {past.length ? (
        <Pressable onPress={() => setShowPast(!showPast)} style={styles.past} accessibilityRole="button" accessibilityState={{ expanded: showPast }}>
          {showPast ? <ChevronUp size={14} color={colors.muted} strokeWidth={2.25} /> : <ChevronDown size={14} color={colors.muted} strokeWidth={2.25} />}
          <PastLabel past={past} />
        </Pressable>
      ) : null}
    </Sheet>
  );
}

function PastLabel({ past }: { past: string[] }) {
  const { t, i18n } = useTranslation();
  const short = (iso: string) => {
    const d = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' }).format(new Date(`${iso}T12:00:00`)).replace('.', '').replace(',', '');
    return capitalize(d, i18n.language);
  };
  const range = past.length === 1 ? short(past[0]) : `${short(past[0])} – ${short(past[past.length - 1]).toLocaleLowerCase(i18n.language)}`;
  return <Text style={styles.pastText}>{t('shopping.picker.past', { range })}</Text>;
}

function Day({ date, meals, chosen, needs, onToggle }: { date: string; meals: MealPlanEntry[]; chosen: string[]; needs: (ids: string[]) => number; onToggle: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const long = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric' }).format(new Date(`${date}T12:00:00`)).replace(',', '');
  const label = date === today() ? t('shopping.picker.todayDay', { day: long }) : long;
  return (
    <View style={styles.day} accessibilityLabel={formatDayLong(date, i18n.language)}>
      <Text style={styles.dayLabel}>{label.toLocaleUpperCase(i18n.language)}</Text>
      {meals.map((entry) => {
        const on = chosen.includes(entry.id!);
        return (
          <Pressable key={entry.id} onPress={() => onToggle(entry.id!)} style={[styles.meal, on && { backgroundColor: colors.tint }]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <View style={[styles.box, on && styles.boxOn]}>{on ? <Check size={15} color={colors.onAction} strokeWidth={3} /> : null}</View>
            <Thumbnail src={entry.recipe?.source?.thumbnail} style={styles.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={styles.slot}>{t(`meal.${entry.slot}`).toLocaleUpperCase(i18n.language)}</Text>
              <Text style={styles.mealTitle} numberOfLines={2}>
                {entry.recipe?.title}
              </Text>
            </View>
            <Text style={styles.needs}>{t('shopping.picker.things', { count: needs([entry.id!]) })}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 21, lineHeight: 30, color: colors.ink },
  sub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preset: { height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, justifyContent: 'center' },
  presetOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  presetText: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  day: { borderRadius: 18, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  dayLabel: { paddingTop: 10, paddingBottom: 6, paddingHorizontal: 14, fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.2, color: colors.muted },
  meal: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: colors.line },
  box: { width: 24, height: 24, borderRadius: 8, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.ink },
  thumb: { width: 36, height: 36, borderRadius: 10, borderWidth: 1.5, borderColor: colors.ink },
  slot: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1, color: colors.muted },
  mealTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  needs: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  past: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  pastText: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
});
