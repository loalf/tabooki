import { CalendarCheck, Camera, Globe, Music2, Play, ThumbsUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Platform } from '@/api/library';
import { addDays, parseIsoDate, today } from '@/lib/week';
import { colors, fonts } from '@/theme';

/** Brand logos aren't in Lucide any more: the same stand-ins as the web app. */
const PLATFORM_ICONS = { youtube: Play, instagram: Camera, tiktok: Music2, facebook: ThumbsUp, web: Globe } as const;

export function PlatformIcon({ platform, size = 13, color = colors.muted }: { platform?: Platform; size?: number; color?: string }) {
  const Icon = PLATFORM_ICONS[platform ?? 'web'];
  return <Icon size={size} color={color} strokeWidth={2.25} />;
}

/** "Menú · hoy", "Menú · jue", "Menú · jue 3": when it's next on the menu. */
export function useOnMenuLabel(date: string): string {
  const { t, i18n } = useTranslation();
  const now = today();
  const day =
    date === now
      ? t('plan.today').toLowerCase()
      : new Intl.DateTimeFormat(i18n.language, date < addDays(now, 7) ? { weekday: 'short' } : { weekday: 'short', day: 'numeric' })
          .format(parseIsoDate(date))
          .replace(/\.$/, '')
          .replace(',', '');
  return t('library.menuBadge', { day });
}

/** The paprika "Menú · hoy" badge on a card or a recipe. */
export function OnMenuBadge({ date, style, big = false }: { date: string; style?: ViewStyle; big?: boolean }) {
  const label = useOnMenuLabel(date);
  return (
    <View style={[styles.badge, { backgroundColor: colors.action }, big && styles.big, style]}>
      <CalendarCheck size={big ? 13 : 12} color={colors.onAction} strokeWidth={2.25} />
      <Text style={[styles.badgeText, { color: colors.onAction }, big && { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

/** The chilli from the .pen ("Icono guindilla"): `on` in paprika, otherwise in the line colour. */
export function Chilli({ on, size = 24 }: { on: boolean; size?: number }) {
  const fill = on ? colors.action : colors.line;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        transform="translate(5.5446 7.6511)"
        fill={fill}
        d="M11.39264 0.29776c0.34969 0.18565 0.69551 0.52979 0.88394 0.87547 0.3477 0.63775 0.37465 1.21973 0.18738 1.9007-0.73781 2.68378-2.67949 4.95148-5.06929 6.32163-1.77279 1.02656-3.80815 1.50984-5.85326 1.38961-0.23903-0.01301-0.47732-0.03668-0.71643-0.04863-0.10218-0.00504-0.20562-0.0116-0.30464-0.03914-0.18307-0.05039-0.33803-0.17262-0.42971-0.33891-0.09633-0.17297-0.11593-0.38766-0.05849-0.57668 0.05378-0.18246 0.17733-0.33633 0.34384-0.42832 0.11556-0.06387 0.47413-0.13957 0.62287-0.17859 0.19245-0.05227 0.38413-0.10723 0.575-0.16488 0.70956-0.22043 1.39612-0.50906 2.05009-0.86168 1.68666-0.89824 2.98991-2.3782 3.66772-4.16486 0.1139-0.2968 0.2202-0.62368 0.30914-0.92865 0.31934-1.09543 0.44731-2.18307 1.56152-2.78141 0.54832-0.29164 1.19027-0.35278 1.78383-0.1699 0.18938 0.06301 0.2707 0.09918 0.44648 0.19424z"
      />
      <Path
        transform="translate(15.8484 5.5533)"
        fill={fill}
        d="M0.64231 2.20129c0.03492-0.03075 0.06141-0.10414 0.08262-0.15101 0.22394-0.49645 0.27293-1.29605-0.33984-1.53266-0.14484-0.05592-0.35836-0.03469-0.38344-0.24943-0.0075-0.06491 0.01078-0.13017 0.05086-0.18177 0.09422-0.11989 0.24949-0.09169 0.37699-0.05349 1.04379 0.31288 1.09078 1.54146 0.6593 2.3626-0.17578-0.09506-0.25711-0.13123-0.44649-0.19424z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10, alignSelf: 'flex-start' },
  big: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, gap: 5 },
  badgeText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16 },
});
