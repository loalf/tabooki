import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, text } from '@/theme';

/** Stands in for a screen until its v3 design is built. `back` for screens pushed over the tabs. */
export function Placeholder({ title, back = false }: { title: string; back?: boolean }) {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.body}>
        {back ? (
          <Pressable onPress={() => router.back()} style={styles.back} accessibilityRole="button" hitSlop={8}>
            <ArrowLeft size={18} color={colors.ink} strokeWidth={2.25} />
            <Text style={[text.label, { fontSize: 14 }]}>{t('common.back')}</Text>
          </Pressable>
        ) : null}
        <Text style={text.title}>{title}</Text>
        <Text style={text.lead}>{t('placeholder')}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 24, paddingTop: 8, gap: 8 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, alignSelf: 'flex-start' },
});
