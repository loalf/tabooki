import { router } from 'expo-router';
import { CalendarCheck, CalendarPlus, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { type RecipeSummary, useRecipes, useSetPlanNext } from '@/api/recipes';
import { Button } from '@/components/Button';
import { Thumbnail } from '@/components/Thumbnail';
import { formatWeek, weeksBetween } from '@/lib/format';
import { today } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

/** "Sin menú" in "v3 · Hoy · sin menú": this week has no menu yet. */
export function NoPlanCard({ week }: { week: string }) {
  const { t, i18n } = useTranslation();
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.iconWrap}>
          <CalendarPlus size={24} color={colors.action} strokeWidth={2.1} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{t('today.noPlanThisWeek')}</Text>
          <Text style={styles.sub}>{t('today.planHint', { week: formatWeek(week, i18n.language) })}</Text>
        </View>
      </View>
      <Button label={t('today.planWeek')} icon={Sparkles} onPress={() => router.navigate('/menu')} />
    </View>
  );
}

/** How many of the longest-forgotten dishes to offer. */
const IDEAS = 8;

/**
 * "Hace tiempo que no las hacéis": dishes cooked before but not for three weeks or more, the
 * longest-forgotten first. The calendar button marks one for the next menu (the planner places it
 * first and plans around it); pressing again unmarks it.
 */
export function Ideas() {
  const { t } = useTranslation();
  const { data: recipes = [] } = useRecipes();
  const now = today();
  const ideas = recipes
    .filter((r) => r.lastCookedOn && weeksBetween(r.lastCookedOn, now) >= 3 && !r.needsReview)
    .sort((a, b) => a.lastCookedOn!.localeCompare(b.lastCookedOn!))
    .slice(0, IDEAS);
  if (!ideas.length) return null;

  return (
    <View style={styles.ideas}>
      <Text style={styles.ideasTitle} accessibilityRole="header">
        {t('today.ideas.title')}
      </Text>
      <Text style={[text.small, { color: colors.muted }]}>{t('today.ideas.sub')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carousel} style={styles.bleed}>
        {ideas.map((recipe) => (
          <Idea key={recipe.id} recipe={recipe} now={now} />
        ))}
      </ScrollView>
    </View>
  );
}

function Idea({ recipe, now }: { recipe: RecipeSummary; now: string }) {
  const { t } = useTranslation();
  const setPlanNext = useSetPlanNext();
  const chosen = recipe.planNext;
  const Icon = chosen ? CalendarCheck : CalendarPlus;
  return (
    <Pressable style={styles.idea} onPress={() => router.push(`/recipe/${recipe.id}`)} accessibilityRole="link">
      <View>
        <Thumbnail src={recipe.source?.thumbnail} style={styles.ideaImage} />
        <Pressable
          onPress={() => setPlanNext.mutate({ id: recipe.id!, planNext: !chosen })}
          accessibilityRole="button"
          accessibilityState={{ selected: chosen }}
          accessibilityLabel={`${chosen ? t('today.ideas.unchoose') : t('today.ideas.choose')}: ${recipe.title}`}
          hitSlop={6}
          style={[styles.choose, chosen && styles.chosen]}>
          <Icon size={17} color={chosen ? colors.onAction : colors.ink} strokeWidth={2.25} />
        </Pressable>
      </View>
      <Text style={styles.ideaTitle} numberOfLines={2}>
        {recipe.title}
      </Text>
      <Text style={styles.ideaWhen}>{t('today.ideas.ago', { count: weeksBetween(recipe.lastCookedOn!, now) })}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 14,
    padding: 18,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 22,
    boxShadow: `0 4px 0 ${colors.ink}`,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 25, color: colors.ink },
  sub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  ideas: { gap: 10, paddingTop: 6 },
  ideasTitle: { fontFamily: fonts.display, fontSize: 18, lineHeight: 26, color: colors.ink },
  bleed: { marginHorizontal: -20 },
  carousel: { gap: 12, paddingHorizontal: 20, paddingBottom: 6 },
  idea: { width: 140, gap: 6 },
  ideaImage: { width: 140, height: 100, borderRadius: 16, borderWidth: 2, borderColor: colors.ink },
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
  chosen: { backgroundColor: colors.action },
  ideaTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  ideaWhen: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.muted },
});
