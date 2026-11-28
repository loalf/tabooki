import type { LucideIcon } from 'lucide-react-native';
import { Check, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fonts } from '@/theme';

/**
 * A rounded chip ("Favoritas", "gluten"): cream with a line border; on, it turns ink. `removable`
 * shows an × instead of a check, for the chosen filters at the start of the row.
 */
export function Chip({
  label,
  icon: Icon,
  iconColor,
  on = false,
  removable = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  icon?: LucideIcon;
  iconColor?: string;
  on?: boolean;
  removable?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  const fg = on ? colors.onAction : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [styles.chip, on && styles.on, pressed && { opacity: 0.7 }]}>
      {on && !removable ? <Check size={14} color={fg} strokeWidth={2.75} /> : Icon ? <Icon size={14} color={on ? fg : (iconColor ?? colors.ink)} strokeWidth={2.25} /> : null}
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
      {on && removable ? <X size={14} color={fg} strokeWidth={2.75} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 18,
  },
  on: { backgroundColor: colors.ink, borderColor: colors.ink },
  label: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19 },
});
