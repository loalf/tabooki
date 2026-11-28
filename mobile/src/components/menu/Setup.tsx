import { Check, ChevronDown, Moon, Sparkles, Sun, Timer, Users, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { type RecipeSummary, useRecipes, useUpdateRecipe } from '@/api/library';
import { useMe } from '@/api/me';
import { type MealPlan, type Slot, type SlotChoice, useCreateMealPlan } from '@/api/plan';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { addDays, parseIsoDate, weekDays } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

import { SLOTS } from './Week';

const TIME_LIMITS = [null, 30, 45, 60] as const;
const SlotIcon = { lunch: Sun, dinner: Moon };

/** "slot@weekday" keys (0 = Monday) of the meals a plan has, to suggest the same next week. */
function pattern(plan: MealPlan | null | undefined): Set<string> | null {
  if (!plan?.entries?.length || !plan.weekStart) return null;
  const monday = parseIsoDate(plan.weekStart).getTime();
  return new Set(plan.entries.map((e) => `${e.slot}@${Math.round((parseIsoDate(e.date!).getTime() - monday) / 86_400_000)}`));
}

/**
 * "v3 · Menú · semana que viene": choosing a week's meals before planning it, from last week's
 * choices. Tap a meal to leave it out (eaten out); servings, a weekday time limit, leftovers,
 * and a wish for this week. Recipes queued "for the next menu" go first. The design's meals
 * chosen on a given day wait for the backend (FEATURES.md 3.0 B); the button is fixed below.
 */
export function Setup({ week, previous }: { week: string; previous?: MealPlan | null }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  const create = useCreateMealPlan();
  const { data: library = [] } = useRecipes();
  const queued = library.filter((r) => r.planNext);
  const days = weekDays(week);
  const [chosen, setChosen] = useState<Set<string>>(() => pattern(previous) ?? new Set(days.flatMap((_, day) => SLOTS.map((slot) => `${slot}@${day}`))));
  const [servings, setServings] = useState(previous?.entries?.[0]?.servings ?? me?.defaultServings ?? 4);
  const [leftovers, setLeftovers] = useState(previous?.leftovers ?? false);
  const [maxMinutes, setMaxMinutes] = useState<number | null>(previous?.weekdayMaxMinutes ?? null);
  const [timeSheet, setTimeSheet] = useState(false);
  // Not carried over: a wish is for one week.
  const [tweak, setTweak] = useState('');
  const letter = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
  const out = days.length * SLOTS.length - chosen.size;

  const toggle = (key: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const submit = () => {
    const slots: SlotChoice[] = [...chosen].map((key) => {
      const [slot, day] = key.split('@');
      return { date: addDays(week, Number(day)), slot: slot as Slot, servings };
    });
    create.mutate({ weekStart: week, slots, leftovers, weekdayMaxMinutes: maxMinutes, tweak: tweak.trim() || null });
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 2 }}>
        <Text style={styles.title} accessibilityRole="header">
          {t('menu.setup.title')}
        </Text>
        <Text style={[text.lead, { fontSize: 14 }]}>{t('menu.setup.sub')}</Text>
      </View>

      <View style={styles.grid}>
        <View style={styles.gridRow}>
          <View style={styles.gridLabel} />
          {days.map((date) => (
            <View key={date} style={styles.gridHead}>
              <Text style={styles.gridLetter}>{letter.format(parseIsoDate(date)).toUpperCase()}</Text>
              <Text style={styles.gridDay}>{parseIsoDate(date).getDate()}</Text>
            </View>
          ))}
        </View>
        {SLOTS.map((slot) => {
          const Icon = SlotIcon[slot];
          return (
            <View key={slot} style={styles.gridRow}>
              <View style={styles.gridLabel}>
                <Icon size={16} color={colors.muted} strokeWidth={2.25} />
              </View>
              {days.map((date, day) => {
                const key = `${slot}@${day}`;
                const on = chosen.has(key);
                return (
                  <Pressable
                    key={key}
                    onPress={() => toggle(key)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric' }).format(parseIsoDate(date))}, ${t(`meal.${slot}`)}`}
                    style={styles.cell}>
                    <View style={[styles.circle, on ? styles.circleOn : styles.circleOut]}>{on ? null : <X size={14} color={colors.muted} strokeWidth={2.25} />}</View>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.circleOn]} />
            <Text style={styles.legendText}>{t('menu.setup.toPlan', { count: chosen.size })}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.circleOut]} />
            <Text style={styles.legendText}>{t('menu.setup.out', { count: out })}</Text>
          </View>
        </View>
      </View>

      {queued.length ? <Queued recipes={queued} /> : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={styles.control} accessibilityLabel={t('plan.setup.servings')}>
          <Users size={17} color={colors.ink} strokeWidth={2.25} />
          <Pressable onPress={() => setServings(Math.max(1, servings - 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('plan.fewer')}>
            <Text style={styles.stepperSign}>−</Text>
          </Pressable>
          <Text style={[text.label, { fontSize: 15, minWidth: 16, textAlign: 'center' }]}>{servings}</Text>
          <Pressable onPress={() => setServings(Math.min(50, servings + 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('plan.more')}>
            <Text style={styles.stepperSign}>+</Text>
          </Pressable>
        </View>
        <Pressable style={[styles.control, { flex: 1 }]} onPress={() => setTimeSheet(true)} accessibilityRole="button" accessibilityLabel={t('plan.setup.weekdayTime')}>
          <Timer size={17} color={colors.ink} strokeWidth={2.25} />
          <Text style={[text.label, { flex: 1 }]} numberOfLines={1}>
            {maxMinutes === null ? t('menu.setup.noLimit') : t('menu.setup.limit', { count: maxMinutes })}
          </Text>
          <ChevronDown size={16} color={colors.ink} strokeWidth={2.25} />
        </Pressable>
        <Pressable
          style={[styles.control, leftovers && styles.controlOn]}
          onPress={() => setLeftovers(!leftovers)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: leftovers }}
          accessibilityHint={t('plan.setup.leftoversHint')}>
          <View style={[styles.check, leftovers && styles.checkOn]}>{leftovers ? <Check size={13} color={colors.onAction} strokeWidth={3} /> : null}</View>
          <Text style={text.label}>{t('menu.setup.leftovers')}</Text>
        </Pressable>
      </View>

      <View style={styles.tweak}>
        <Sparkles size={18} color={colors.action} strokeWidth={2.25} />
        <TextInput
          value={tweak}
          onChangeText={setTweak}
          placeholder={t('menu.setup.tweak')}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={500}
          style={styles.tweakInput}
          accessibilityLabel={t('plan.tweak.title')}
        />
      </View>

      {create.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
      <Button
        label={create.isPending ? (tweak.trim() ? t('plan.tweak.applying') : t('plan.setup.creating')) : t('menu.setup.create', { count: chosen.size })}
        icon={Sparkles}
        busy={create.isPending}
        disabled={chosen.size === 0}
        onPress={submit}
      />

      <Sheet open={timeSheet} onClose={() => setTimeSheet(false)} label={t('common.close')}>
        <Text style={styles.title}>{t('plan.setup.weekdayTime')}</Text>
        <View style={styles.options}>
          {TIME_LIMITS.map((limit, i) => (
            <Pressable
              key={String(limit)}
              onPress={() => {
                setMaxMinutes(limit);
                setTimeSheet(false);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: maxMinutes === limit }}
              style={[styles.option, i < TIME_LIMITS.length - 1 && styles.divider]}>
              <Text style={[text.body, { flex: 1, fontFamily: fonts.uiBold }]}>{limit === null ? t('plan.setup.noLimit') : t('menu.setup.limitLong', { count: limit })}</Text>
              {maxMinutes === limit ? <Check size={18} color={colors.action} strokeWidth={2.75} /> : null}
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}

/** Recipes queued "for the next menu": the planner places them first. Tapping × takes one out. */
function Queued({ recipes }: { recipes: RecipeSummary[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.queued}>
      {recipes.map((recipe, i) => (
        <QueuedRow key={recipe.id} recipe={recipe} last={i === recipes.length - 1} />
      ))}
      <Text style={[styles.legendText, { paddingHorizontal: 12, paddingBottom: 10 }]}>{t('menu.setup.queuedHint')}</Text>
    </View>
  );
}

function QueuedRow({ recipe, last }: { recipe: RecipeSummary; last: boolean }) {
  const { t } = useTranslation();
  const update = useUpdateRecipe(recipe.id!);
  return (
    <View style={[styles.queuedRow, !last && styles.divider]}>
      <Thumbnail src={recipe.source?.thumbnail} style={styles.queuedThumb} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[styles.legendText, { color: colors.action, fontFamily: fonts.uiBold, letterSpacing: 1, textTransform: 'uppercase' }]}>{t('menu.setup.queued')}</Text>
        <Text style={[text.label, { fontSize: 15 }]} numberOfLines={1}>
          {recipe.title}
        </Text>
      </View>
      <Pressable onPress={() => update.mutate({ planNext: false })} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('today.ideas.unchoose')} style={styles.remove}>
        <X size={16} color={colors.ink} strokeWidth={2.25} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink },
  grid: { gap: 8, padding: 14, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20 },
  gridRow: { flexDirection: 'row', alignItems: 'center' },
  gridLabel: { width: 24, alignItems: 'center' },
  gridHead: { flex: 1, alignItems: 'center' },
  gridLetter: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, color: colors.muted },
  gridDay: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  cell: { flex: 1, alignItems: 'center' },
  circle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  circleOn: { backgroundColor: colors.tint, borderWidth: 1.5, borderColor: colors.ink },
  circleOut: { borderWidth: 1.5, borderColor: colors.muted, borderStyle: 'dashed' },
  legend: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1.5, borderTopColor: colors.line },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 14, height: 14, borderRadius: 7 },
  legendText: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  queued: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20, overflow: 'hidden' },
  queuedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  queuedThumb: { width: 52, height: 52, borderRadius: 12, borderWidth: 2, borderColor: colors.action },
  remove: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  control: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 14, backgroundColor: colors.surface },
  controlOn: { backgroundColor: colors.tint, borderColor: colors.action },
  stepperSign: { fontFamily: fonts.uiBold, fontSize: 18, lineHeight: 22, color: colors.ink, paddingHorizontal: 2 },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.action, borderColor: colors.action },
  tweak: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted, borderRadius: 18 },
  tweakInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, padding: 0, maxHeight: 120 },
  options: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
});
