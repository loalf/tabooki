import { CircleAlert, Flame } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useMe } from '@/api/me';
import { type MealPlanEntry, type Slot, useMealPlan } from '@/api/plan';
import { AccountSheet, useReopenAccount } from '@/components/AccountSheet';
import { Avatar } from '@/components/Avatar';
import { MealSheet } from '@/components/menu/MealSheet';
import { Notice } from '@/components/Notice';
import { Sello } from '@/components/Sello';
import { MealCard, MealRow, NoMeal } from '@/components/today/Meals';
import { Rediscover } from '@/components/library/Rediscover';
import { NoPlanCard } from '@/components/today/NoPlan';
import { Pending } from '@/components/today/Pending';
import { formatDayLong, formatNumber } from '@/lib/format';
import { dayKcal, gapText } from '@/lib/kcal';
import { addDays, mondayOf, today } from '@/lib/week';
import { colors, fonts } from '@/theme';

const SLOTS: Slot[] = ['lunch', 'dinner'];

/**
 * "v3 · Hoy": what we're eating today, ready to cook, and the few things that can't wait. In the
 * evening dinner comes first, and the title says so ("Hoy cenamos"): it's what's next. Without a menu, the nudge to plan and a few dishes
 * nobody has made for a while.
 */
export default function Today() {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  const [account, setAccount] = useState(false);
  useReopenAccount(useCallback(() => setAccount(true), []));
  const now = today();
  const thisWeek = mondayOf(now);
  const plan = useMealPlan(thisWeek);
  const lastWeek = useMealPlan(addDays(thisWeek, -7));
  const nextWeek = useMealPlan(addDays(thisWeek, 7));
  const [evening] = useState(() => new Date().getHours() >= 16);
  const [refreshing, setRefreshing] = useState(false);
  const [changing, setChanging] = useState<MealPlanEntry | null>(null);
  const openMeal = changing ? (plan.data?.entries?.find((e) => e.id === changing.id) ?? null) : null;

  const meals = SLOTS.map((slot) => ({ slot, entry: plan.data?.entries?.find((e) => e.date === now && e.slot === slot) }));
  const [first, second] = evening ? [meals[1], meals[0]] : meals;
  const kcal = dayKcal(plan.data, now);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([plan.refetch(), lastWeek.refetch(), nextWeek.refetch()]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.action} colors={[colors.action]} />}>
        <View style={styles.topBar}>
          <View style={styles.brand}>
            <Sello size={30} />
            <Text style={styles.word}>tabooki</Text>
          </View>
          <Pressable onPress={() => setAccount(true)} accessibilityRole="button" accessibilityLabel={t('account.title')} hitSlop={6}>
            <Avatar name={me?.displayName || me?.email || ''} />
          </Pressable>
        </View>

        <View style={styles.heading}>
          <Text style={styles.date}>{formatDayLong(now, i18n.language)}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {t(`today.title.${first.slot}`)}
            {plan.data === null ? '…' : ''}
          </Text>
          {kcal != null ? (
            <View style={styles.kcal}>
              <Flame size={16} color={colors.paprika} strokeWidth={2.25} />
              <Text style={[styles.kcalText, { flexShrink: 1 }]}>
                {[t('today.kcal', { kcal: formatNumber(kcal.kcal, i18n.language) }), ...kcal.gaps.map((g) => gapText(g, t, i18n.language))].join(' + ')}
              </Text>
            </View>
          ) : null}
        </View>

        {plan.isPending ? (
          <View style={styles.skeleton} accessibilityLabel={t('common.loading')} />
        ) : plan.isError ? (
          <Notice icon={CircleAlert} title={t('signIn.error.network.title')}>
            {t('today.pullToRetry')}
          </Notice>
        ) : !plan.data ? (
          <>
            <NoPlanCard week={thisWeek} />
            <Rediscover where="today" />
          </>
        ) : (
          <>
            {first.entry ? <MealCard plan={plan.data} slot={first.slot} entry={first.entry} onChange={() => setChanging(first.entry!)} /> : <NoMeal slot={first.slot} />}
            {second.entry ? <MealRow plan={plan.data} slot={second.slot} entry={second.entry} /> : <NoMeal slot={second.slot} />}
          </>
        )}

        <Pending
          plans={[lastWeek.data, plan.data]}
          nextWeek={nextWeek.isPending ? undefined : (nextWeek.data ?? null)}
          thisWeek={thisWeek}
        />
      </ScrollView>
      <AccountSheet open={account} onClose={() => setAccount(false)} />
      <MealSheet plan={openMeal ? plan.data! : null} entry={openMeal} onClose={() => setChanging(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 20, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 40 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  word: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.paprika },
  heading: { gap: 4 },
  date: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 40, color: colors.ink },
  kcal: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  kcalText: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.muted },
  skeleton: { height: 337, borderRadius: 22, backgroundColor: colors.sunk },
});
