import { ArrowDown, ArrowLeft, ArrowUp, TriangleAlert } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type CostCall, type Costs, formatUsd, useCosts } from '@/api/costs';
import { backToAccount } from '@/components/AccountSheet';
import { colors, fonts, text } from '@/theme';

/** Tasks named in "Por tarea, este mes"; the rest add up as "Otras". */
const TASKS = 4;
/** The last calls listed at the bottom. */
const RECENT = 10;

/**
 * "v3 · Costes de IA", from the account sheet: what the AI calls cost this month and compared with
 * last month, per link, since the start; the last six months as bars; this month by task.
 */
export default function CostsScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const costs = useCosts();

  return (
    <ScrollView style={[styles.screen, { marginTop: insets.top }]} contentContainerStyle={styles.content}>
      <Pressable onPress={backToAccount} style={styles.back} hitSlop={8} accessibilityRole="button">
        <ArrowLeft size={20} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.backText}>{t('account.title')}</Text>
      </Pressable>
      <Text style={styles.title} accessibilityRole="header">
        {t('costs.title')}
      </Text>
      {costs.data ? (
        costs.data.allTime?.calls ? (
          <Report costs={costs.data} />
        ) : (
          <Text style={text.lead}>{t('costs.none')}</Text>
        )
      ) : costs.isError ? (
        <Text style={text.lead}>{t('costs.loadError')}</Text>
      ) : (
        <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />
      )}
    </ScrollView>
  );
}

function Report({ costs }: { costs: Costs }) {
  const { t, i18n } = useTranslation();
  const usd = (value: number) => formatUsd(value, i18n.language);
  const thisMonth = costs.thisMonth!;
  const lastMonth = costs.lastMonth!;
  const difference = thisMonth.usd - lastMonth.usd;
  const months = costs.months ?? [];
  const lastName = months.length > 1 ? monthName(months[months.length - 2].month ?? '', i18n.language, 'long') : '';
  const steps = costs.byStepThisMonth ?? [];
  const tasks = [
    ...steps.slice(0, TASKS).map((g) => ({ label: t(`costs.step.${g.name}`, { defaultValue: g.name }), usd: g.usd })),
    ...(steps.length > TASKS ? [{ label: t('costs.v3.others'), usd: steps.slice(TASKS).reduce((sum, g) => sum + g.usd, 0) }] : []),
  ];
  const most = Math.max(...tasks.map((task) => task.usd), 0);

  return (
    <>
      <View style={{ gap: 2 }}>
        <Text style={styles.eyebrow}>{t('costs.v3.thisMonth')}</Text>
        <View style={styles.headline}>
          <Text style={styles.big}>{usd(thisMonth.usd)}</Text>
          {lastMonth.calls && Math.abs(difference) >= 0.01 ? (
            <View style={styles.compare}>
              {difference < 0 ? <ArrowDown size={14} color={colors.muted} strokeWidth={2.25} /> : <ArrowUp size={14} color={colors.muted} strokeWidth={2.25} />}
              <Text style={styles.compareText}>{t(difference < 0 ? 'costs.v3.less' : 'costs.v3.more', { amount: usd(Math.abs(difference)), month: lastName })}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.tiles}>
        <Tile value={costs.perLink != null ? usd(costs.perLink) : '–'} label={t('costs.v3.perLink')} />
        <Tile
          value={new Intl.NumberFormat(i18n.language).format(thisMonth.calls)}
          label={[t('costs.v3.calls', { count: thisMonth.calls }), thisMonth.failed ? t('costs.v3.failed', { count: thisMonth.failed }) : null].filter(Boolean).join(' · ')}
        />
        <Tile value={usd(costs.allTime!.usd)} label={t('costs.v3.allTime')} />
      </View>

      {costs.unpricedCalls ? (
        <View style={styles.warning}>
          <TriangleAlert size={16} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1 }]}>{t('costs.unpriced', { count: costs.unpricedCalls })}</Text>
        </View>
      ) : null}

      <Months months={months} />

      {tasks.length ? (
        <View style={[styles.card, { gap: 14 }]}>
          <Text style={styles.cardTitle}>{t('costs.v3.byStep')}</Text>
          {tasks.map((task) => (
            <View key={task.label} style={{ gap: 6 }}>
              <View style={styles.taskLine}>
                <Text style={styles.taskLabel}>{task.label}</Text>
                <Text style={styles.taskValue}>{usd(task.usd)}</Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${most > 0 ? Math.max((task.usd / most) * 100, task.usd > 0 ? 2 : 0) : 0}%` }]} />
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {costs.recent?.length ? (
        <View style={{ gap: 10 }}>
          <Text style={styles.section}>{t('costs.recent')}</Text>
          <View style={styles.card}>
            {costs.recent.slice(0, RECENT).map((call, i) => (
              <Recent key={i} call={call} first={i === 0} />
            ))}
          </View>
        </View>
      ) : null}
      <Text style={styles.footnote}>{t('costs.footnote')}</Text>
    </>
  );
}

function monthName(month: string, locale: string, style: 'short' | 'long' = 'short'): string {
  return month ? new Intl.DateTimeFormat(locale, { month: style, timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`)).replace('.', '') : '';
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

/** Six months as bars, each with its amount; this month in paprika. One series, so no legend. */
function Months({ months }: { months: NonNullable<Costs['months']> }) {
  const { t, i18n } = useTranslation();
  const max = Math.max(...months.map((m) => m.usd), 0);
  const current = months.length - 1;
  const amount = (value: number) => new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  return (
    <View style={[styles.card, { gap: 14 }]} accessibilityLabel={`${t('costs.months')}: ${months.map((m) => `${monthName(m.month ?? '', i18n.language, 'long')} ${formatUsd(m.usd, i18n.language)}`).join(', ')}`}>
      <Text style={styles.cardTitle}>{t('costs.months')}</Text>
      <View style={styles.bars} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {months.map((m, i) => (
          <View key={m.month} style={styles.barColumn}>
            <Text style={[styles.barValue, i === current && { color: colors.ink, fontFamily: fonts.uiBold }]}>{amount(m.usd)}</Text>
            <View style={[styles.bar, { height: max > 0 ? Math.max((m.usd / max) * BAR_HEIGHT, m.usd > 0 ? 4 : 0) : 0 }, i === current && { backgroundColor: colors.action }]} />
            <Text style={styles.barMonth}>{monthName(m.month ?? '', i18n.language)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const BAR_HEIGHT = 90;

function Recent({ call, first }: { call: CostCall; first: boolean }) {
  const { t, i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(call.at!));
  const generic: Record<string, string> = {
    classify: 'classifyWhat',
    foods: 'foodsWhat',
    substitutes: 'substitutesWhat',
    bedca: 'bedcaWhat',
    usda: 'usdaWhat',
    embed: 'embedWhat',
    search: 'searchWhat',
    translate: 'translateWhat',
    annotate: 'annotateWhat',
    taste_profile: 'tasteWhat',
    notes_fit: 'tasteWhat',
    tweak: 'tasteWhat',
    dictation: 'tasteWhat',
  };
  const what = call.sourceTitle ?? call.sourceUrl ?? t(`costs.${generic[call.step ?? ''] ?? 'deletedLink'}`);
  return (
    <View style={[styles.recent, !first && styles.divider]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.taskLabel} numberOfLines={1}>
          {what}
        </Text>
        <Text style={styles.recentSub} numberOfLines={1}>
          {when} · {t(`costs.step.${call.step}`, { defaultValue: call.step })}
          {!call.ok ? <Text style={{ color: colors.action }}> · {call.error ? t('costs.failedWith', { error: call.error }) : t('costs.failed', { count: 1 })}</Text> : null}
        </Text>
      </View>
      <Text style={styles.taskValue}>{call.usd != null ? formatUsd(call.usd, i18n.language) : '–'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 18 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 36 },
  backText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 42, color: colors.ink, marginTop: -4 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  headline: { flexDirection: 'row', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' },
  big: { fontFamily: fonts.display, fontSize: 34, lineHeight: 46, color: colors.ink },
  compare: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  compareText: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.muted },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, gap: 4, padding: 12, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  tileValue: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 23, color: colors.ink, fontVariant: ['tabular-nums'] },
  tileLabel: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  warning: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.sunk },
  card: { padding: 18, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  cardTitle: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  barColumn: { flex: 1, alignItems: 'center', gap: 6 },
  barValue: { fontFamily: fonts.uiMedium, fontSize: 11, lineHeight: 15, color: colors.muted, fontVariant: ['tabular-nums'] },
  bar: { alignSelf: 'stretch', borderRadius: 8, backgroundColor: '#EEC4AC' },
  barMonth: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  taskLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  taskLabel: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink, flexShrink: 1 },
  taskValue: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 7, borderRadius: 4, backgroundColor: colors.sunk, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4, backgroundColor: colors.ink },
  section: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  recentSub: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  footnote: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
});
