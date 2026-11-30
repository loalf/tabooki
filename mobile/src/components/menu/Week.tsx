import { CalendarPlus, CheckCheck, ChevronDown, ChevronRight, CornerDownRight, Flame, Lock, Moon, Plus, Sparkles, Sun, TriangleAlert, UtensilsCrossed } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type MealPlan, type MealPlanEntry, type Slot, useAddMeal } from '@/api/plan';
import { Thumbnail } from '@/components/Thumbnail';
import { formatNumber, formatWeekday } from '@/lib/format';
import { dayKcal, dayKcalText } from '@/lib/kcal';
import { mealKcalText, mealMinutes, mealTitle } from '@/lib/meal';
import { firstWarning } from '@/lib/reasons';
import { parseIsoDate, today, weekDays } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

export const SLOTS: Slot[] = ['lunch', 'dinner'];
const SlotIcon = { lunch: Sun, dinner: Moon };

/** "Sábado 28". */
export function dayTitle(date: string, locale: string): string {
  const s = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric' }).format(parseIsoDate(date)).replace(',', '');
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

/**
 * "Tira de días": the week at a glance, today in ink. A dot per meal: ink when planned (or made),
 * paprika when it wasn't made, an outline when it's eaten out, light while it's still to come.
 */
export function DayStrip({ plan, onPick }: { plan: MealPlan; onPick: (date: string) => void }) {
  const { i18n } = useTranslation();
  const now = today();
  const letter = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
  return (
    <View style={styles.strip}>
      {weekDays(plan.weekStart!).map((date) => {
        const isToday = date === now;
        const past = date < now;
        return (
          <Pressable
            key={date}
            onPress={() => onPick(date)}
            accessibilityRole="button"
            accessibilityLabel={dayTitle(date, i18n.language)}
            accessibilityState={{ selected: isToday }}
            style={[styles.tile, isToday ? styles.tileToday : past ? null : styles.tileFuture]}>
            <Text style={[styles.tileLetter, isToday && { color: colors.onAction }]}>{letter.format(parseIsoDate(date)).toUpperCase()}</Text>
            <Text style={[styles.tileDay, isToday ? { color: colors.onAction } : past ? { color: colors.muted } : null]}>{parseIsoDate(date).getDate()}</Text>
            <View style={styles.dots}>
              {SLOTS.map((slot) => {
                const entry = plan.entries?.find((e) => e.date === date && e.slot === slot);
                const dot = !entry
                  ? styles.dotOut
                  : entry.cooked === false
                    ? { backgroundColor: colors.action }
                    : isToday
                      ? { backgroundColor: colors.onAction }
                      : past
                        ? { backgroundColor: colors.ink }
                        : { backgroundColor: colors.line };
                return <View key={slot} style={[styles.dot, dot]} />;
              })}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The two chips under the strip: the week's balance, and what's special about it. */
export function WeekChips({ average, plan, onBalance, onTweak }: { average: number | null; plan: MealPlan; onBalance: () => void; onTweak: () => void }) {
  const { t, i18n } = useTranslation();
  const label = plan.tweakLabel?.[i18n.language.startsWith('en') ? 'en' : 'es'];
  const unread = Boolean(plan.tweak && !plan.tweakRules);
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Pressable style={styles.chip} onPress={onBalance} accessibilityRole="button">
        <Flame size={15} color={colors.paprika} strokeWidth={2.25} />
        <Text style={styles.chipText} numberOfLines={1}>
          {average !== null ? t('menu.weekView.kcalPerDay', { kcal: formatNumber(average, i18n.language) }) : t('menu.weekView.balance')}
        </Text>
        <ChevronRight size={15} color={colors.ink} strokeWidth={2.25} />
      </Pressable>
      <Pressable style={[styles.chip, unread && { borderColor: colors.action }]} onPress={onTweak} accessibilityRole="button">
        {unread ? <TriangleAlert size={15} color={colors.action} strokeWidth={2.25} /> : <Sparkles size={15} color={colors.action} strokeWidth={2.25} />}
        <Text style={styles.chipText} numberOfLines={1}>
          {plan.tweak ? (unread ? t('menu.weekView.tweakUnread') : (label ?? plan.tweak)) : t('menu.weekView.tweakNone')}
        </Text>
        <ChevronRight size={15} color={colors.ink} strokeWidth={2.25} />
      </Pressable>
    </View>
  );
}

/** "Lun 23 – Vie 27 · 10 comidas": the days already eaten, folded away. */
export function PastDays({ plan, days, onOpen }: { plan: MealPlan; days: string[]; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const short = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' });
  const meals = (plan.entries ?? []).filter((e) => days.includes(e.date!)).length;
  const range = days.length === 1 ? short.format(parseIsoDate(days[0])) : `${short.format(parseIsoDate(days[0]))} – ${short.format(parseIsoDate(days.at(-1)!))}`;
  return (
    <Pressable style={styles.past} onPress={onOpen} accessibilityRole="button">
      <CheckCheck size={16} color={colors.action} strokeWidth={2.25} />
      <Text style={[text.label, { flex: 1, color: colors.muted }]}>{t('plan.pastDays', { range: range.charAt(0).toLocaleUpperCase() + range.slice(1), count: meals })}</Text>
      <ChevronDown size={16} color={colors.muted} strokeWidth={2.25} />
    </Pressable>
  );
}

/** A day: its title (today in a card, with "HOY"), its kcal, and its lunch and dinner. */
export function Day({ plan, date, onMeal }: { plan: MealPlan; date: string; onMeal: (entry: MealPlanEntry) => void }) {
  const { t, i18n } = useTranslation();
  const isToday = date === today();
  const kcal = dayKcal(plan, date);
  return (
    <View style={[isToday ? styles.todayCard : null, date < today() && { opacity: 0.7 }]}>
      <View style={styles.dayHead}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={styles.dayTitle} accessibilityRole="header">
            {dayTitle(date, i18n.language)}
          </Text>
          {isToday ? (
            <View style={styles.todayPill}>
              <Text style={styles.todayText}>{t('plan.today').toUpperCase()}</Text>
            </View>
          ) : null}
        </View>
        {kcal !== null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }}>
            <Flame size={14} color={colors.paprika} strokeWidth={2.25} />
            <Text style={[text.small, { color: colors.muted, flexShrink: 1 }]}>{dayKcalText(kcal, t, i18n.language)}</Text>
          </View>
        ) : null}
      </View>
      {SLOTS.map((slot) => {
        const entry = plan.entries?.find((e) => e.date === date && e.slot === slot);
        return entry ? <MealRow key={slot} plan={plan} entry={entry} onPress={() => onMeal(entry)} /> : <EmptySlot key={slot} plan={plan} date={date} slot={slot} />;
      })}
    </View>
  );
}

/** A planned lunch or dinner: tap it for everything you can do with it. */
function MealRow({ plan, entry, onPress }: { plan: MealPlan; entry: MealPlanEntry; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const recipe = entry.recipe;
  const slot = entry.slot ?? 'dinner';
  const Icon = SlotIcon[slot];
  const leftoverOf = entry.leftoverOfId ? plan.entries?.find((e) => e.id === entry.leftoverOfId) : undefined;
  // Said on Hoy ("No la hicimos"): it stays in the week, but reads as not made; so do its leftovers.
  const notCooked = entry.cooked === false || leftoverOf?.cooked === false;
  const warning = firstWarning(entry);
  const kcal = mealKcalText(entry, i18n.language);
  const minutes = mealMinutes(entry);
  const meta = [minutes != null ? t('today.minutes', { count: minutes }) : null, kcal].filter(Boolean).join(' · ');
  const title = mealTitle(entry) ?? t('plan.noRecipe');

  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t(`meal.${slot}`)}: ${title}`}>
      <MealThumb entry={entry} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon size={12} color={colors.muted} strokeWidth={2.25} />
          <Text style={styles.eyebrow}>
            {t(`meal.${slot}`)} · {entry.side ? t('meal.twoDishes') : t('today.servings', { count: entry.servings })}
          </Text>
        </View>
        <Text style={[styles.title, (!recipe || notCooked) && { color: colors.muted }]} numberOfLines={2}>
          {title}
        </Text>
        {notCooked ? (
          <View style={styles.flag}>
            <UtensilsCrossed size={12} color={colors.muted} strokeWidth={2.25} />
            <Text style={[styles.meta, { fontFamily: fonts.uiBold }]}>{t('plan.notCooked')}</Text>
          </View>
        ) : leftoverOf ? (
          <View style={styles.flag}>
            <CornerDownRight size={12} color={colors.action} strokeWidth={2.25} />
            <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>{t('today.leftoversOf', { day: formatWeekday(leftoverOf.date!, i18n.language) })}</Text>
          </View>
        ) : warning ? (
          <View style={styles.flag}>
            <TriangleAlert size={12} color={colors.action} strokeWidth={2.25} />
            <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>
              {[t(`plan.why.short.${warning}`), kcal].filter(Boolean).join(' · ')}
            </Text>
          </View>
        ) : meta ? (
          <Text style={styles.meta}>{meta}</Text>
        ) : null}
      </View>
      {entry.locked ? <Lock size={16} color={colors.muted} strokeWidth={2.25} accessibilityLabel={t('plan.sheet.locked')} /> : null}
    </Pressable>
  );
}

/** A meal's photo; two, one over the other, for a meal of two dishes. */
export function MealThumb({ entry, size = 60 }: { entry: MealPlanEntry; size?: number }) {
  if (!entry.side) return <Thumbnail src={entry.recipe?.source?.thumbnail} style={[styles.thumb, { width: size, height: size }]} />;
  const small = Math.round(size * 0.73);
  return (
    <View style={{ width: size, height: size }}>
      <Thumbnail src={entry.recipe?.source?.thumbnail} style={[styles.thumb, { width: small, height: small, borderRadius: 12 }]} />
      <Thumbnail src={entry.side.source?.thumbnail} style={[styles.thumb, { width: small, height: small, borderRadius: 12, position: 'absolute', right: 0, bottom: 0 }]} />
    </View>
  );
}

/** A meal the menu leaves out (eaten out): one tap plans it after all. */
function EmptySlot({ plan, date, slot }: { plan: MealPlan; date: string; slot: Slot }) {
  const { t } = useTranslation();
  const add = useAddMeal();
  const Icon = SlotIcon[slot];
  return (
    <Pressable style={styles.empty} disabled={add.isPending} onPress={() => add.mutate({ planId: plan.id!, date, slot })} accessibilityRole="button">
      <Icon size={14} color={colors.muted} strokeWidth={2.25} />
      <Text style={[text.label, { color: colors.muted, flex: 1 }]}>{t('today.out', { meal: t(`meal.${slot}`) })}</Text>
      <Plus size={15} color={colors.muted} strokeWidth={2.5} />
      <Text style={[text.label, { color: colors.muted }]}>{t('menu.weekView.planIt')}</Text>
    </Pressable>
  );
}

/** "Semana que viene · …" at the end of the week. */
export function NextWeekRow({ planned, onPress }: { planned: boolean | undefined; onPress: () => void }) {
  const { t } = useTranslation();
  if (planned === undefined) return null;
  return (
    <Pressable style={styles.next} onPress={onPress} accessibilityRole="link">
      <CalendarPlus size={18} color={colors.ink} strokeWidth={2.25} />
      <Text style={[text.label, { flex: 1, fontSize: 14 }]}>{planned ? t('menu.weekView.nextPlanned') : t('menu.weekView.nextEmpty')}</Text>
      <ChevronRight size={18} color={colors.muted} strokeWidth={2.25} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', gap: 6 },
  tile: { flex: 1, height: 62, gap: 3, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  tileToday: { backgroundColor: colors.ink, borderColor: colors.ink },
  tileFuture: { backgroundColor: colors.surface },
  tileLetter: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, color: colors.muted },
  tileDay: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dotOut: { borderWidth: 1, borderColor: colors.muted, borderStyle: 'dashed' },
  chip: {
    flex: 1,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 12,
    paddingRight: 8,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 14,
  },
  chipText: { flex: 1, fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  past: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.sunk },
  todayCard: { paddingTop: 12, paddingHorizontal: 12, paddingBottom: 4, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 20 },
  dayHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 4 },
  dayTitle: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 23, color: colors.ink },
  todayPill: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.action },
  todayText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1, color: colors.onAction },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  thumb: { width: 60, height: 60, borderRadius: 14, borderWidth: 2, borderColor: colors.ink },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1, color: colors.muted, textTransform: 'uppercase' },
  title: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  meta: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  flag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 14,
  },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14 },
});
