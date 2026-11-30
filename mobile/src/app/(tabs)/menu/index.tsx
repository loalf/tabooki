import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NO_FILTERS, useRecipes } from '@/api/library';
import { type MealPlanEntry, useMealPlan, useWeekPlan } from '@/api/plan';
import { Button } from '@/components/Button';
import { MealSheet } from '@/components/menu/MealSheet';
import { Setup } from '@/components/menu/Setup';
import { Day, DayStrip, NextWeekRow, PastDays, WeekChips } from '@/components/menu/Week';
import { PlanActions, TweakSheet, WeekBalance } from '@/components/menu/WeekSheets';
import { formatWeek } from '@/lib/format';
import { weekKcal } from '@/lib/kcal';
import { addDays, isValidIsoDate, mondayOf, today, weekDays } from '@/lib/week';
import { colors, fonts, tappable, text } from '@/theme';

/**
 * "v3 · Menú": the week's menu. A planned week: the day strip, the week's balance and wish,
 * then day by day (days already eaten folded away), each meal opening its sheet. A week not
 * planned yet: "Planifica la semana". Past weeks are the history. ?week= opens a given week.
 */
export default function Menu() {
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<{ week?: string }>();
  const thisWeek = mondayOf(today());
  const [week, setWeek] = useState(isValidIsoDate(params.week ?? null) ? mondayOf(params.week!) : thisWeek);
  // A link with another ?week= opens that week.
  const [linked, setLinked] = useState(params.week);
  if (params.week !== linked) {
    setLinked(params.week);
    if (isValidIsoDate(params.week ?? null)) setWeek(mondayOf(params.week!));
  }
  const plan = useMealPlan(week);
  // The same week, planned or not: the meals already chosen for it, before it's planned.
  const draft = useWeekPlan(week);
  const previous = useMealPlan(addDays(week, -7));
  const next = useMealPlan(addDays(week, 7));
  const library = useRecipes(NO_FILTERS);
  const [sheet, setSheet] = useState<'actions' | 'tweak' | 'balance' | null>(null);
  const [meal, setMeal] = useState<MealPlanEntry | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Record<string, number>>({});
  const now = today();

  const label =
    week === thisWeek ? t('menu.thisWeek') : week === addDays(thisWeek, 7) ? t('menu.nextWeek') : week === addDays(thisWeek, -7) ? t('menu.lastWeek') : null;
  const range = formatWeek(week, i18n.language);
  const go = (offset: number) => {
    setWeek(addDays(week, offset * 7));
    setShowPast(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([plan.refetch(), next.refetch()]);
    setRefreshing(false);
  };

  const days = weekDays(week);
  const past = days.filter((d) => d < now);
  // Fold the days already eaten, when it's the current week and there's something left to see.
  const fold = past.length > 0 && past.length < 7 && !showPast;
  const visible = fold ? days.filter((d) => d >= now) : days;
  // Keep the open sheet's meal fresh (servings, lock…) as the week changes.
  const openMeal = meal ? (plan.data?.entries?.find((e) => e.id === meal.id) ?? null) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.action} colors={[colors.action]} />}>
        {plan.data ? (
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} accessibilityRole="header">
                {t('tabs.menu')}
              </Text>
              <Text style={styles.week}>{label ? `${label} · ${range}` : range}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable onPress={() => go(-1)} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('plan.previousWeek')}>
                <ChevronLeft size={18} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
              <Pressable onPress={() => go(1)} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('plan.nextWeek')}>
                <ChevronRight size={18} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
              <Pressable onPress={() => setSheet('actions')} style={styles.more} accessibilityRole="button" accessibilityLabel={t('plan.options')}>
                <Ellipsis size={20} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.title} accessibilityRole="header">
              {t('tabs.menu')}
            </Text>
            <View style={styles.weekPill}>
              <Pressable onPress={() => go(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('plan.previousWeek')}>
                <ChevronLeft size={20} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
              <View style={{ alignItems: 'center' }}>
                <Text style={[text.label, { fontSize: 15 }]}>{label ?? range}</Text>
                {label ? <Text style={[text.small, { color: colors.muted }]}>{range}</Text> : null}
              </View>
              <Pressable onPress={() => go(1)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('plan.nextWeek')}>
                <ChevronRight size={20} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
            </View>
          </>
        )}

        {plan.isPending ? (
          <View style={{ gap: 12 }}>
            <View style={{ height: 62, borderRadius: 16, backgroundColor: colors.sunk }} />
            <View style={{ height: 200, borderRadius: 20, backgroundColor: colors.sunk }} />
          </View>
        ) : plan.isError ? (
          <Text style={text.lead}>{t('plan.loadError')}</Text>
        ) : plan.data ? (
          <>
            <DayStrip
              plan={plan.data}
              onPick={(date) => {
                if (date < now) setShowPast(true);
                requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, (offsets.current[date] ?? 0) - 12), animated: true }));
              }}
            />
            <WeekChips average={weekKcal(plan.data, days).average} plan={plan.data} onBalance={() => setSheet('balance')} onTweak={() => setSheet('tweak')} />
            {fold ? <PastDays plan={plan.data} days={past} onOpen={() => setShowPast(true)} /> : null}
            {visible.map((date) => (
              <View key={date} onLayout={(e) => (offsets.current[date] = e.nativeEvent.layout.y)}>
                <Day plan={plan.data!} date={date} onMeal={setMeal} />
              </View>
            ))}
            {week >= thisWeek ? <NextWeekRow planned={next.isPending ? undefined : Boolean(next.data)} onPress={() => go(1)} /> : null}
          </>
        ) : library.data?.length === 0 ? (
          <View style={{ gap: 12, alignItems: 'flex-start' }}>
            <Text style={styles.empty}>{t('plan.emptyLibraryTitle')}</Text>
            <Text style={text.lead}>{t('plan.emptyLibrary')}</Text>
            <Button label={t('plan.toLibrary')} tone="secondary" onPress={() => router.navigate('/recetas')} />
          </View>
        ) : week < thisWeek ? (
          <Text style={text.lead}>{t('menu.pastNoPlan')}</Text>
        ) : previous.isPending ? null : (
          // Keyed by week: the choices start over for each week.
          <Setup key={week} week={week} previous={previous.data} draft={draft.data} />
        )}
      </ScrollView>

      {plan.data ? (
        <>
          <PlanActions plan={plan.data} open={sheet === 'actions'} onClose={() => setSheet(null)} onTweak={() => setSheet('tweak')} />
          <TweakSheet plan={plan.data} open={sheet === 'tweak'} onClose={() => setSheet(null)} />
          <WeekBalance plan={plan.data} open={sheet === 'balance'} onClose={() => setSheet(null)} />
        </>
      ) : null}
      <MealSheet plan={openMeal ? plan.data! : null} entry={openMeal} onClose={() => setMeal(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 16, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 42, color: colors.ink },
  week: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted },
  arrow: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  more: { ...tappable(2), width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  weekPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.sunk },
  empty: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
});
