import { router } from 'expo-router';
import { CalendarPlus, ChevronRight, ShoppingBasket, UtensilsCrossed } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { chosenMeals, type MealPlan, type MealPlanEntry, useUpdateMeal, useWeekPlan } from '@/api/plan';
import { useShoppingList } from '@/api/shopping';
import { MealThumb } from '@/components/menu/Week';
import { StarRating } from '@/components/StarRating';
import { mealTitle } from '@/lib/meal';
import { toBuy, useShoppingWeek } from '@/lib/shopping';
import { toast } from '@/lib/toast';
import { formatWeek, formatWeekday } from '@/lib/format';
import { addDays, parseIsoDate, today } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

type ToRate = { plan: MealPlan; entry: MealPlanEntry };

/**
 * "Pendiente" in "v3 · Hoy": what can't wait, each row only when it applies. Rate what you ate in
 * the last two days, plan next week (from Friday on), and how the shopping is going.
 */
export function Pending({
  plans,
  nextWeek,
  thisWeek,
}: {
  plans: (MealPlan | null | undefined)[];
  nextWeek: MealPlan | null | undefined;
  thisWeek: string;
}) {
  const { t } = useTranslation();
  const now = today();
  // Meals of the last two days nobody has rated (leftovers are the same dish, so not those).
  const toRate: ToRate[] = plans
    .flatMap((plan) => (plan?.entries ?? []).map((entry) => ({ plan: plan!, entry })))
    .filter(
      ({ entry }) =>
        entry.recipe && !entry.leftoverOfId && entry.rating == null && entry.cooked !== false && entry.date! < now && entry.date! >= addDays(now, -2),
    )
    .sort((a, b) => (b.entry.date! + b.entry.slot).localeCompare(a.entry.date! + a.entry.slot))
    .slice(0, 2);
  // From Friday on, nudge to plan next week.
  const weekendish = [0, 5, 6].includes(parseIsoDate(now).getDay());
  const nudge = nextWeek === null && weekendish;
  // The same week as Compra: next week's list once this week's is behind us.
  const shoppingWeek = useShoppingWeek();
  const list = useShoppingList({ week: shoppingWeek.week }, { live: false, enabled: Boolean(shoppingWeek.plan) });
  const items = toBuy(list.data?.items ?? []);
  const shopping = Boolean(shoppingWeek.plan) && list.data?.planned && items.length > 0;

  const count = toRate.length + (nudge ? 1 : 0) + (shopping ? 1 : 0);
  if (count === 0) return null;

  const rows = [
    ...toRate.map(({ plan, entry }) => <RateRow key={entry.id} plan={plan} entry={entry} />),
    nudge ? <NextWeekRow key="next" week={addDays(thisWeek, 7)} /> : null,
    shopping ? <ShoppingRow key="shopping" done={items.filter((i) => i.checked).length} total={items.length} /> : null,
  ].filter(Boolean);

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header">
          {t('today.pending')}
        </Text>
        <View style={styles.count}>
          <Text style={styles.countText}>{count}</Text>
        </View>
      </View>
      <View style={styles.list}>
        {rows.map((row, i) => (
          <View key={i} style={[styles.item, i < rows.length - 1 && styles.divider]}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

/** "¿Qué tal la comida de ayer?" with stars, or "No la hicimos": then it stays on the menu as not made. */
function RateRow({ plan, entry }: ToRate) {
  const { t, i18n } = useTranslation();
  const update = useUpdateMeal();
  const yesterday = entry.date === addDays(today(), -1);
  const title = mealTitle(entry) ?? '';
  const question = t(yesterday ? 'today.rate.yesterday' : 'today.rate.day', {
    meal: t(`meal.${entry.slot}`).toLowerCase(),
    day: formatWeekday(entry.date!, i18n.language),
  });

  return (
    <View style={[styles.rowInner, update.isPending && { opacity: 0.6 }]}>
      <MealThumb entry={entry} size={44} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1} accessibilityLabel={`${question} ${title}`}>
          {question}
        </Text>
        <StarRating
          label={title || question}
          disabled={update.isPending}
          // One rating for the whole meal here; cook mode rates each dish on its own.
          onRate={(rating) => update.mutate({ planId: plan.id!, entry: entry.id!, rating, ...(entry.side ? { sideRating: rating } : {}) })}
        />
      </View>
      <Pressable
        style={styles.notMade}
        disabled={update.isPending}
        onPress={() => {
          // Its leftovers from today on stop being leftovers (the dish is cooked then instead); the undo links them again.
          const leftovers = (plan.entries ?? []).filter((e) => e.leftoverOfId === entry.id && e.date! >= today()).map((e) => e.id!);
          const undo = async () => {
            await update.mutateAsync({ planId: plan.id!, entry: entry.id!, cooked: null, locked: entry.locked ?? false });
            for (const id of leftovers) await update.mutateAsync({ planId: plan.id!, entry: id, leftoverOf: entry.id! });
          };
          update.mutate(
            { planId: plan.id!, entry: entry.id!, cooked: false },
            {
              onSuccess: () =>
                toast({
                  icon: UtensilsCrossed,
                  title: t('today.notCookedSaved'),
                  action: { label: t('common.undo'), run: () => void undo().catch(() => toast({ tone: 'error', title: t('plan.restoreError') })) },
                }),
            },
          );
        }}
        accessibilityRole="button"
        accessibilityLabel={`${t('today.notCooked')}: ${title}`}>
        <UtensilsCrossed size={16} color={colors.muted} strokeWidth={2.25} />
        <Text style={styles.notMadeText}>{t('today.notCooked')}</Text>
      </Pressable>
    </View>
  );
}

function NextWeekRow({ week }: { week: string }) {
  const { t, i18n } = useTranslation();
  const chosen = chosenMeals(useWeekPlan(week).data).length;
  return (
    <View style={styles.rowInner}>
      <View style={styles.leadIcon}>
        <CalendarPlus size={20} color={colors.ink} strokeWidth={2.1} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{t('today.nextWeekEmpty')}</Text>
        <Text style={styles.rowSub}>
          {chosen ? `${formatWeek(week, i18n.language)} · ${t('today.chosenMeals', { count: chosen })}` : formatWeek(week, i18n.language)}
        </Text>
      </View>
      <Pressable
        onPress={() => router.navigate({ pathname: '/menu', params: { week } })}
        accessibilityRole="button"
        style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}>
        <Text style={[text.label, { color: colors.onAction }]}>{t('today.plan')}</Text>
      </Pressable>
    </View>
  );
}

function ShoppingRow({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  const left = total - done;
  return (
    <Pressable style={styles.rowInner} onPress={() => router.navigate('/compra')} accessibilityRole="link">
      <View style={styles.leadIcon}>
        <ShoppingBasket size={20} color={colors.ink} strokeWidth={2.1} />
      </View>
      <View style={[styles.rowText, { gap: 7 }]}>
        <View style={styles.line}>
          <Text style={styles.rowTitle}>{t('tabs.shopping')}</Text>
          <Text style={styles.rowSub}>{left ? t('today.shoppingLeft', { count: left, total }) : t('today.shoppingDone')}</Text>
        </View>
        <View style={styles.bar}>
          <View style={[styles.barDone, { width: `${(done / total) * 100}%` }]} />
        </View>
      </View>
      <ChevronRight size={18} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { fontFamily: fonts.display, fontSize: 20, lineHeight: 29, color: colors.ink },
  count: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.onAction },
  list: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20, overflow: 'hidden' },
  item: { padding: 14 },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  leadIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 6 },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  rowSub: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  notMade: { width: 56, alignItems: 'center', gap: 2 },
  notMadeText: { fontFamily: fonts.uiBold, fontSize: 10, lineHeight: 12, color: colors.muted, textAlign: 'center' },
  smallButton: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.action,
    boxShadow: `0 2px 0 ${colors.ink}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ translateY: 2 }], boxShadow: `0 0 0 ${colors.ink}` },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.sunk, overflow: 'hidden' },
  barDone: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
});
