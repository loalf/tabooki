import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/theme';

/** The first letter of someone's name in a tinted circle ("Avatar" in the .pen). */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initial = name.trim().charAt(0).toLocaleUpperCase() || '·';
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[styles.initial, { fontSize: size * 0.4, lineHeight: size * 0.56 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { backgroundColor: colors.tint, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.uiBold, color: colors.ink },
});
