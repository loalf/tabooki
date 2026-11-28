import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, tappable, text } from '@/theme';

/**
 * Placeholder until the v3 screens are designed and approved in tabooki.pen.
 * It only proves the brand fonts, colours and the tappable style render on each platform.
 */
export default function Skeleton() {
  const { t } = useTranslation();

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <Text style={styles.wordmark}>tabooki</Text>
        <Text style={text.body}>{t('skeleton.tagline')}</Text>
        <Text style={[text.muted, styles.note]}>{t('skeleton.note')}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={[text.button, { color: colors.onAction }]}>{t('skeleton.action')}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 24 },
  body: { flex: 1, justifyContent: 'center', gap: 12 },
  wordmark: { ...text.title, fontSize: 44, color: colors.paprika },
  note: { marginTop: 8 },
  button: {
    ...tappable(),
    height: 52,
    borderRadius: radius.button,
    backgroundColor: colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Pressing sinks the button onto its shadow.
  pressed: { transform: [{ translateY: 3 }], boxShadow: `0 0 0 ${colors.ink}` },
});
