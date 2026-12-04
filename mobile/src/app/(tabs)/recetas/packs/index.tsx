import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Pack, usePacks } from '@/api/packs';
import { PackCard } from '@/components/packs/PackCard';
import { colors, fonts, text } from '@/theme';

/**
 * "Packs" (design page Packs): every pack, those the household has first, then those in the
 * reader's language, then the others (the API orders them by language already).
 */
export default function Packs() {
  const { t } = useTranslation();
  const packs = usePacks();
  const list = packs.data ?? [];
  const mine = t('packs.languageCode');
  const sections: { key: string; label: string; packs: Pack[] }[] = [
    { key: 'added', label: t('packs.list.added'), packs: list.filter((p) => p.added) },
    { key: 'add', label: t('packs.list.toAdd'), packs: list.filter((p) => !p.added && p.language === mine) },
    { key: 'other', label: t(`packs.list.inLanguage.${mine === 'es' ? 'en' : 'es'}`), packs: list.filter((p) => !p.added && p.language !== mine) },
  ].filter((s) => s.packs.length > 0);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('common.back')} style={styles.back}>
          <ArrowLeft size={19} color={colors.ink} strokeWidth={2.25} />
        </Pressable>
        <View style={{ gap: 2 }}>
          <Text style={styles.title} accessibilityRole="header">
            {t('packs.list.title')}
          </Text>
          <Text style={[text.lead, { fontSize: 14, lineHeight: 20 }]}>{t('packs.list.lead')}</Text>
        </View>
        {packs.isPending ? <View style={styles.skeleton} /> : null}
        {packs.isError ? <Text style={text.lead}>{t('packs.error')}</Text> : null}
        {packs.isSuccess && list.length === 0 ? <Text style={text.lead}>{t('packs.list.none')}</Text> : null}
        {sections.map((section) => (
          <View key={section.key} style={{ gap: 10, paddingTop: 4 }}>
            <Text style={styles.eyebrow}>{section.label}</Text>
            {section.packs.map((pack) => (
              <PackCard key={pack.id} pack={pack} onPress={() => router.push({ pathname: '/recetas/packs/[id]', params: { id: pack.id } })} />
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 16, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 42, color: colors.ink },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted },
  skeleton: { height: 104, borderRadius: 20, backgroundColor: colors.sunk },
});
