import { router } from 'expo-router';

import { useRecipeHref } from '@/components/recipe/open';
import { ChefHat, CornerDownRight, Lock, Moon, Shuffle, Star, Sun } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { MealPlan, MealPlanEntry, Slot } from '@/api/plan';
import { Button } from '@/components/Button';
import { MealThumb } from '@/components/menu/Week';
import { Thumbnail } from '@/components/Thumbnail';
import { formatWeekday } from '@/lib/format';
import { mealKcalText, mealMinutes, mealTitle } from '@/lib/meal';
import { colors, fonts, tappable, text } from '@/theme';

const SlotIcon = { lunch: Sun, dinner: Moon };

/** Cook mode for a meal: its servings, its second dish, and the meal to count as cooked and rate at the end. */
export function cookHref(plan: MealPlan, entry: MealPlanEntry, from = 'hoy') {
  return {
    pathname: '/cook/[id]',
    params: { id: entry.recipe!.id!, servings: String(entry.servings ?? ''), plan: plan.id!, entry: entry.id!, from, ...(entry.side?.id ? { side: entry.side.id, date: entry.date!, slot: entry.slot! } : {}) },
  } as const;
}

/** The meal this entry is leftovers of, if it is. */
function leftoverSource(plan: MealPlan, entry: MealPlanEntry) {
  return entry.leftoverOfId ? plan.entries?.find((e) => e.id === entry.leftoverOfId) : undefined;
}

/**
 * "Lunch card" in "v3 · Hoy": the next meal, big. Photo with the meal tag (and a lock when it's
 * kept when replanning), title, what it takes, and Cocinar / Cambiar.
 */
export function MealCard({ plan, slot, entry, onChange }: { plan: MealPlan; slot: Slot; entry: MealPlanEntry; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const recipeHref = useRecipeHref();
  const recipe = entry.recipe;
  const leftoverOf = leftoverSource(plan, entry);
  const Icon = SlotIcon[slot];
  const kcal = mealKcalText(entry, i18n.language);
  const minutes = mealMinutes(entry);
  const title = mealTitle(entry) ?? t('today.noRecipe');
  const open = () => (recipe ? router.push(recipeHref(recipe.id!)) : router.navigate('/menu'));

  return (
    <View style={styles.card}>
      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={title}>
        <Thumbnail src={recipe?.source?.thumbnail} style={styles.photo} />
        <View style={styles.tag}>
          <Icon size={14} color={colors.ink} strokeWidth={2.25} />
          <Text style={text.label}>{t(`meal.${slot}`)}</Text>
        </View>
        {entry.locked ? (
          <View style={styles.kept} accessibilityLabel={t('today.kept')}>
            <Lock size={15} color={colors.ink} strokeWidth={2.25} />
          </View>
        ) : null}
      </Pressable>
      <View style={styles.body}>
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          {leftoverOf ? (
            <View style={styles.leftovers}>
              <CornerDownRight size={14} color={colors.action} strokeWidth={2.25} />
              <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>
                {t('today.leftoversOf', { day: formatWeekday(leftoverOf.date!, i18n.language) })}
              </Text>
            </View>
          ) : (
            <Text style={styles.meta}>
              {[
                t('today.servings', { count: entry.servings }),
                minutes != null ? t('today.minutes', { count: minutes }) : null,
                kcal,
              ]
                .filter(Boolean)
                .join(' · ')}
              {recipe?.rating != null ? (
                <>
                  {' · '}
                  <Star size={13} color={colors.muted} fill={colors.muted} /> {t('today.lastTime', { rating: recipe.rating })}
                </>
              ) : null}
            </Text>
          )}
        </View>
        <View style={styles.actions}>
          {recipe && !leftoverOf ? (
            <Button label={t('today.cook')} icon={ChefHat} onPress={() => router.push(cookHref(plan, entry))} style={{ flex: 1 }} />
          ) : recipe ? (
            <Button label={t('today.view')} onPress={open} style={{ flex: 1 }} />
          ) : null}
          <Button label={t('today.change')} tone="secondary" icon={Shuffle} onPress={onChange} style={recipe ? undefined : { flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

/** "Dinner row" in "v3 · Hoy": the other meal of the day, small, with a round cook button. */
export function MealRow({ plan, slot, entry }: { plan: MealPlan; slot: Slot; entry: MealPlanEntry }) {
  const { t, i18n } = useTranslation();
  const recipeHref = useRecipeHref();
  const recipe = entry.recipe;
  const leftoverOf = leftoverSource(plan, entry);
  const Icon = SlotIcon[slot];
  const minutes = mealMinutes(entry);
  const title = mealTitle(entry) ?? t('today.noRecipe');
  const meta = leftoverOf
    ? t('today.leftoversOf', { day: formatWeekday(leftoverOf.date!, i18n.language) })
    : [minutes != null ? t('today.minutes', { count: minutes }) : null, mealKcalText(entry, i18n.language)].filter(Boolean).join(' · ');

  return (
    <View style={styles.row}>
      <Pressable
        style={styles.rowMain}
        onPress={() => (recipe ? router.push(recipeHref(recipe.id!)) : router.navigate('/menu'))}
        accessibilityRole="link">
        <MealThumb entry={entry} size={72} />
        <View style={styles.rowText}>
          <View style={styles.eyebrow}>
            <Icon size={13} color={colors.muted} strokeWidth={2.25} />
            <Text style={styles.eyebrowText}>
              {t(`meal.${slot}`)} · {entry.side ? t('meal.twoDishes') : t('today.servings', { count: entry.servings })}
            </Text>
          </View>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {title}
          </Text>
          {meta ? <Text style={[styles.rowMeta, leftoverOf && { color: colors.action, fontFamily: fonts.uiBold }]}>{meta}</Text> : null}
        </View>
      </Pressable>
      {recipe && !leftoverOf ? (
        <Pressable
          onPress={() => router.push(cookHref(plan, entry))}
          accessibilityRole="button"
          accessibilityLabel={`${t('today.cook')}: ${title}`}
          style={({ pressed }) => [styles.cookRound, pressed && styles.pressed]}>
          <ChefHat size={20} color={colors.ink} strokeWidth={2.25} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A meal the menu leaves empty today: eating out. */
export function NoMeal({ slot }: { slot: Slot }) {
  const { t } = useTranslation();
  const Icon = SlotIcon[slot];
  return (
    <View style={styles.out}>
      <Icon size={16} color={colors.muted} strokeWidth={2.25} />
      <Text style={[text.label, { color: colors.muted, fontSize: 14 }]}>{t('today.out', { meal: t(`meal.${slot}`) })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 22,
    boxShadow: `0 4px 0 ${colors.ink}`,
    overflow: 'hidden',
  },
  photo: { height: 190, width: '100%', borderBottomWidth: 2, borderColor: colors.ink },
  tag: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 12,
  },
  kept: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { gap: 14, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 18 },
  text: { gap: 4 },
  title: { fontFamily: fonts.uiBold, fontSize: 20, lineHeight: 25, color: colors.ink },
  meta: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.muted },
  leftovers: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actions: { flexDirection: 'row', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  thumb: { width: 72, height: 72, borderRadius: 16, borderWidth: 2, borderColor: colors.ink },
  rowText: { flex: 1, gap: 3 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  eyebrowText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1, color: colors.muted, textTransform: 'uppercase' },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 23, color: colors.ink },
  rowMeta: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  cookRound: {
    ...tappable(2),
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ translateY: 2 }], boxShadow: `0 0 0 ${colors.ink}` },
  out: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 18,
  },
});
