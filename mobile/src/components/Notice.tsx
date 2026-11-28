import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, text } from '@/theme';

/** The tinted box with an icon in a cream circle ("Mira tu correo" in "v3 · Contraseña olvidada"). */
export function Notice({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <View style={styles.box} accessibilityRole="alert">
      <View style={styles.iconWrap}>
        <Icon size={18} color={colors.action} strokeWidth={2.25} />
      </View>
      <View style={styles.text}>
        <Text style={[text.body, { fontFamily: text.label.fontFamily }]}>{title}</Text>
        {children ? <Text style={styles.detail}>{children}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: 12, padding: 16, backgroundColor: colors.tint, borderRadius: radius.card },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 4 },
  detail: { ...text.small, lineHeight: 19 },
});
