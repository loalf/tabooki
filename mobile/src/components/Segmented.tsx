import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';

/**
 * A row of mutually exclusive options ("Cualquiera · Ligeras · Contundentes"). A real choice turns
 * ink; "any" (value null) chosen is just a cream pill, since it filters nothing.
 */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
  outline = false,
}: {
  label: string;
  options: { value: T | null; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
  /** A choice between equals (this week or next, lunch or dinner): the chosen one is a white pill. */
  outline?: boolean;
}) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option) => {
        const on = option.value === value;
        const filtering = on && option.value !== null && !outline;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[styles.option, on && (filtering ? styles.ink : outline ? styles.outlined : styles.cream)]}>
            <Text style={[styles.text, filtering && { color: colors.onAction }]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 3, padding: 3, backgroundColor: colors.sunk, borderRadius: 14 },
  option: { flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  ink: { backgroundColor: colors.ink, borderColor: colors.ink },
  cream: { backgroundColor: colors.surface, borderColor: colors.line },
  outlined: { backgroundColor: colors.surface, borderColor: colors.ink },
  text: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
});
