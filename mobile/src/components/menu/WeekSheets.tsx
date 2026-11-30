import { Flame, RefreshCw, Sparkles, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { type MealPlan, useDeleteMealPlan, useRegenerateMealPlan, useTweakWeek } from '@/api/plan';
import { useTasteProfile } from '@/api/taste';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { formatNames, formatNumber, formatWeek } from '@/lib/format';
import { gapText, weekKcal } from '@/lib/kcal';
import { dishesOf } from '@/lib/meal';
import { groupsText } from '@/lib/taste';
import { parseIsoDate, today, weekDays } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

import { dayTitle } from './Week';

/** The rare, sweeping actions on a whole week, out of the way of everyday ones. */
export function PlanActions({ plan, open, onClose, onTweak }: { plan: MealPlan; open: boolean; onClose: () => void; onTweak: () => void }) {
  const { t } = useTranslation();
  const regenerate = useRegenerateMealPlan();
  const remove = useDeleteMealPlan();
  const [confirming, setConfirming] = useState(false);
  const unlocked = plan.entries?.filter((e) => !e.locked).length ?? 0;

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.title}>{t('plan.actions')}</Text>
      <View style={styles.rows}>
        <Row
          icon={Sparkles}
          title={plan.tweak ? t('plan.tweak.change') : t('plan.tweak.title')}
          hint={t('plan.tweak.actionHint')}
          onPress={() => {
            onClose();
            onTweak();
          }}
        />
        <Row
          icon={RefreshCw}
          title={t('plan.regenerate')}
          hint={t('plan.regenerateHint')}
          busy={regenerate.isPending}
          disabled={unlocked === 0}
          onPress={() => regenerate.mutate(plan.id!, { onSuccess: onClose })}
        />
        <Row
          icon={Trash2}
          danger
          last
          title={confirming ? t('common.confirmDelete') : t('plan.delete')}
          hint={t('plan.deleteHint')}
          busy={remove.isPending}
          onPress={() => (confirming ? remove.mutate(plan, { onSuccess: onClose }) : setConfirming(true))}
        />
      </View>
      {regenerate.isError || remove.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
    </Sheet>
  );
}

function Row({
  icon: Icon,
  title,
  hint,
  danger = false,
  busy = false,
  disabled = false,
  last = false,
  onPress,
}: {
  icon: typeof Sparkles;
  title: string;
  hint: string;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" style={[styles.row, !last && styles.divider, disabled && { opacity: 0.5 }]}>
      <View style={[styles.rowIcon, danger && { backgroundColor: colors.tint }]}>
        {busy ? <ActivityIndicator size="small" color={colors.action} /> : <Icon size={17} color={danger ? colors.action : colors.ink} strokeWidth={2.25} />}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[text.label, { fontSize: 14 }, danger && { color: colors.action }]}>{title}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
    </Pressable>
  );
}

/**
 * "¿Algo especial esta semana?": a one-week wish in plain words ("mi madre viene el jueves, sin
 * cerdo"); the week is planned again with it (locked meals stay). Takes a few seconds.
 */
export function TweakSheet({ plan, open, onClose }: { plan: MealPlan; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [value, setValue] = useState(plan.tweak ?? '');
  const tweak = useTweakWeek();
  // Each time it opens, start from the week's wish as it is now.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setValue(plan.tweak ?? '');
  }
  const apply = (next: string | null) => tweak.mutate({ planId: plan.id!, tweak: next }, { onSuccess: onClose });
  const label = plan.tweakLabel?.[i18n.language.startsWith('en') ? 'en' : 'es'];
  const unread = Boolean(plan.tweak && !plan.tweakRules);

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.title}>{t('plan.tweak.title')}</Text>
      <Text style={[text.small, { color: colors.muted }]}>{t('plan.tweak.hint')}</Text>
      {plan.tweak ? (
        <View style={[styles.current, unread && { borderColor: colors.action }]}>
          <Text style={[text.small, { fontFamily: fonts.uiBold }]}>{unread ? t('plan.tweak.unread') : t('plan.tweak.thisWeek')}</Text>
          <Text style={text.small}>{unread ? `«${plan.tweak}»` : (label ?? plan.tweak)}</Text>
        </View>
      ) : null}
      <TextInput
        value={value}
        onChangeText={setValue}
        multiline
        maxLength={500}
        placeholder={t('plan.tweak.placeholder')}
        placeholderTextColor={colors.muted}
        style={styles.input}
        textAlignVertical="top"
        accessibilityLabel={t('plan.tweak.title')}
      />
      {tweak.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
      <Button label={tweak.isPending ? t('plan.tweak.applying') : t('plan.tweak.apply')} icon={Sparkles} busy={tweak.isPending} disabled={!value.trim()} onPress={() => apply(value)} />
      {plan.tweak ? <Button label={t('plan.tweak.clear')} tone="secondary" disabled={tweak.isPending} onPress={() => apply(null)} /> : null}
    </Sheet>
  );
}

/**
 * "v3 · La semana (sheet)": calories per day and their average (days with a meal out don't
 * count: unknown isn't zero), then how the week stands against the household's weekly limits.
 */
export function WeekBalance({ plan, open, onClose }: { plan: MealPlan; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { data: profile } = useTasteProfile();
  const days = weekDays(plan.weekStart!);
  const { average, perDay } = weekKcal(plan, days);
  const max = Math.max(...perDay.map((d) => d.kcal ?? 0), average ?? 0, 1);
  const letter = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
  const now = today();
  // Days left out of the average, each with what it lacks: "Miércoles 25 (cena fuera)".
  const missing = perDay.filter((d) => !d.complete);
  const missingText = formatNames(
    missing.map((d, i) => {
      const name = dayTitle(d.date, i18n.language);
      return `${i ? name.toLocaleLowerCase(i18n.language) : name} (${d.gaps.map((g) => gapText(g, t, i18n.language)).join(', ')})`;
    }),
    i18n.language,
  );
  // Each weekly limit: how many meals this week bring that food group (leftovers are the same dish).
  const meals = (plan.entries ?? []).filter((e) => e.recipe && !e.leftoverOfId);
  const limits = (profile?.rules?.weekly ?? []).map((rule) => ({
    rule,
    count: meals.filter((e) => dishesOf(e).some((dish) => dish.foodGroups?.some((g) => rule.groups.includes(g)))).length,
  }));

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={styles.title}>{t('menu.balance.title')}</Text>
        <Text style={[text.small, { color: colors.muted }]}>{formatWeek(plan.weekStart!, i18n.language)}</Text>
      </View>
      {average !== null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Flame size={24} color={colors.paprika} strokeWidth={2.25} />
          <Text style={styles.big}>≈ {formatNumber(average, i18n.language)}</Text>
          <Text style={[text.small, { color: colors.muted, flex: 1 }]}>{t('menu.balance.perDay')}</Text>
        </View>
      ) : (
        <Text style={text.lead}>{t('menu.balance.unknown')}</Text>
      )}
      <View style={styles.bars} accessibilityRole="summary">
        {average !== null ? <View style={[styles.averageLine, { bottom: 24 + (average / max) * 90 }]} /> : null}
        {perDay.map((d) => {
          const height = d.kcal !== null ? Math.max(10, (d.kcal / max) * 90) : 0;
          // A day with a meal out: a dashed bar the size of an average day, filled up to what's known.
          const outline = Math.max(height + 6, ((average ?? max) / max) * 90);
          const fill = d.date === now ? colors.action : '#EFBFA2';
          return (
            <View
              key={d.date}
              style={styles.barCol}
              accessibilityLabel={`${dayTitle(d.date, i18n.language)}: ${d.kcal !== null ? `${d.kcal} kcal` : '—'}${d.gaps.length ? ` + ${d.gaps.map((g) => gapText(g, t, i18n.language)).join(', ')}` : ''}`}>
              <View style={{ height: 90, alignSelf: 'stretch', justifyContent: 'flex-end' }}>
                {d.complete ? (
                  <View style={[styles.bar, { height, backgroundColor: fill }]} />
                ) : (
                  <View style={[styles.bar, styles.barPartial, { height: outline }]}>
                    {height ? <View style={[styles.barKnown, { height, backgroundColor: fill }]} /> : null}
                  </View>
                )}
              </View>
              <Text style={[styles.barLetter, d.date === now && { color: colors.ink, fontFamily: fonts.uiBold }]}>{letter.format(parseIsoDate(d.date)).toUpperCase()}</Text>
            </View>
          );
        })}
      </View>
      {missing.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={styles.legendDashed} />
          <Text style={[text.small, { color: colors.muted, flex: 1 }]}>{t('menu.balance.notCounted', { days: missingText, count: missing.length })}</Text>
        </View>
      ) : null}
      {limits.length ? (
        <View style={{ gap: 14, paddingTop: 14, borderTopWidth: 1.5, borderTopColor: colors.line }}>
          {limits.map(({ rule, count }, i) => {
            const over = rule.max !== null && count > rule.max;
            const under = rule.min !== null && count < rule.min;
            const target = rule.max ?? rule.min ?? count;
            const names = groupsText(rule.groups, t);
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={[text.label, { fontSize: 14 }]}>{names.charAt(0).toLocaleUpperCase() + names.slice(1)}</Text>
                  <Text style={styles.hint}>
                    {rule.max !== null ? t('menu.balance.max', { count: rule.max }) : t('menu.balance.min', { count: rule.min ?? 0 })}
                    {over || under ? ` · ${over ? t('menu.balance.over') : t('menu.balance.under')}` : ''}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {Array.from({ length: Math.max(target, count) }, (_, j) => (
                    <View key={j} style={[styles.limitDot, j < count ? { backgroundColor: over && j >= (rule.max ?? 0) ? colors.ink : colors.action } : styles.limitDotEmpty]} />
                  ))}
                </View>
                <Text style={[text.label, (over || under) && { color: colors.action }]}>{rule.max !== null || rule.min !== null ? `${count}/${target}` : count}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 34, color: colors.ink },
  rows: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  rowIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  hint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  current: { gap: 2, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  input: { minHeight: 100, padding: 12, fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 14 },
  big: { fontFamily: fonts.uiBold, fontSize: 30, lineHeight: 36, color: colors.ink },
  bars: { flexDirection: 'row', gap: 10, paddingTop: 8 },
  averageLine: { position: 'absolute', left: 0, right: 0, zIndex: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.ink },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  bar: { width: '100%', borderRadius: 8 },
  barPartial: { justifyContent: 'flex-end', overflow: 'hidden', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted },
  barKnown: { width: '100%' },
  barLetter: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 18, color: colors.muted },
  legendDashed: { width: 16, height: 16, borderRadius: 5, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted },
  limitDot: { width: 13, height: 13, borderRadius: 7 },
  limitDotEmpty: { borderWidth: 1.5, borderColor: colors.line },
});
