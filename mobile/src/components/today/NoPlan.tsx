import { router } from 'expo-router';
import { CalendarPlus, Sparkles } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { chosenMeals, useWeekPlan } from '@/api/plan';
import { Button } from '@/components/Button';
import { formatWeek } from '@/lib/format';
import { colors, fonts } from '@/theme';

/** "Sin menú" in "v3 · Hoy · sin menú": this week has no menu yet (maybe a few meals chosen for it). */
export function NoPlanCard({ week }: { week: string }) {
  const { t, i18n } = useTranslation();
  const chosen = chosenMeals(useWeekPlan(week).data).length;
  const range = formatWeek(week, i18n.language);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.iconWrap}>
          <CalendarPlus size={24} color={colors.action} strokeWidth={2.1} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.title}>{t('today.noPlanThisWeek')}</Text>
          <Text style={styles.sub}>
            {chosen ? t('today.planHintChosen', { week: range, chosen: t('today.chosenMeals', { count: chosen }) }) : t('today.planHint', { week: range })}
          </Text>
        </View>
      </View>
      <Button label={t('today.planWeek')} icon={Sparkles} onPress={() => router.navigate('/menu')} />
    </View>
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
});
