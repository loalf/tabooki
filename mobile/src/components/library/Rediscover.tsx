import { router } from 'expo-router';

import { useRecipeHref } from '@/components/recipe/open';
import { CalendarCheck, CalendarPlus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { type RecipeSummary, useRecipes, useUpdateRecipe } from '@/api/library';
import { useOnMenu } from '@/api/plan';
import { Thumbnail } from '@/components/Thumbnail';
import { weeksBetween } from '@/lib/format';
import { today } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

/** Cooked before, but not for four weeks or more. */
const FORGOTTEN_AFTER_WEEKS = 4;
const HOW_MANY = 10;

/**
 * "Hace tiempo que no las hacéis": dishes the household has made, longest-forgotten first, not the
 * ones already back on the menu. On Hoy (no menu yet) each has a button to put it in the next menu.
 */
export function Rediscover({ where }: { where: 'today' | 'library' }) {
  const { t } = useTranslation();
  const { data: recipes = [] } = useRecipes();
  const onMenu = useOnMenu();
  const now = today();
  const forgotten = recipes
    .filter((r) => r.lastCookedOn && weeksBetween(r.lastCookedOn, now) >= FORGOTTEN_AFTER_WEEKS && !r.needsReview && !onMenu.has(r.id!))
    .sort((a, b) => a.lastCookedOn!.localeCompare(b.lastCookedOn!))
    .slice(0, HOW_MANY);
  if (!forgotten.length) return null;
  const big = where === 'today';

  return (
    <View style={{ gap: 10, paddingTop: big ? 6 : 0 }}>
      <Text style={[styles.title, !big && { fontSize: 17, lineHeight: 25 }]} accessibilityRole="header">
        {t('today.ideas.title')}
      </Text>
      {big ? <Text style={[text.small, { color: colors.muted }]}>{t('today.ideas.sub')}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel} style={styles.bleed}>
        {forgotten.map((recipe) => (
          <Idea key={recipe.id} recipe={recipe} now={now} big={big} />
        ))}
      </ScrollView>
    </View>
  );
}

function Idea({ recipe, now, big }: { recipe: RecipeSummary; now: string; big: boolean }) {
  const { t } = useTranslation();
  const recipeHref = useRecipeHref();
  const update = useUpdateRecipe(recipe.id!);
  const chosen = recipe.planNext;
  const Icon = chosen ? CalendarCheck : CalendarPlus;
  const width = big ? 140 : 136;
  return (
    <Pressable style={{ width, gap: 6 }} onPress={() => router.push(recipeHref(recipe.id!))} accessibilityRole="link">
      <View>
        <Thumbnail src={recipe.source?.thumbnail} style={[styles.image, { width, height: big ? 100 : 96 }]} />
        {big ? (
          <Pressable
            onPress={() => update.mutate({ planNext: !chosen })}
            accessibilityRole="button"
            accessibilityState={{ selected: chosen }}
            accessibilityLabel={`${chosen ? t('today.ideas.unchoose') : t('today.ideas.choose')}: ${recipe.title}`}
            hitSlop={6}
            style={[styles.choose, chosen && { backgroundColor: colors.action }]}>
            <Icon size={17} color={chosen ? colors.onAction : colors.ink} strokeWidth={2.25} />
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.ideaTitle, !big && { fontSize: 13, lineHeight: 16 }]} numberOfLines={2}>
        {recipe.title}
      </Text>
      <Text style={[styles.when, !big && { fontSize: 11, lineHeight: 16 }]}>{t('today.ideas.ago', { count: weeksBetween(recipe.lastCookedOn!, now) })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 18, lineHeight: 26, color: colors.ink },
  bleed: { marginHorizontal: -20 },
  carousel: { gap: 12, paddingHorizontal: 20, paddingBottom: 6 },
  image: { borderRadius: 16, borderWidth: 2, borderColor: colors.ink },
  choose: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ideaTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  when: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.muted },
});
