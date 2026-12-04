import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAddPacks, usePacks, useSkipPacks } from '@/api/packs';
import { Button } from '@/components/Button';
import { PackCard } from '@/components/packs/PackCard';
import { colors, fonts, text } from '@/theme';

/**
 * "Empezar · elige packs" (design page Packs): right after the first sign-in, while the library
 * is empty, a few packs to start with. Shown once: adding packs or skipping is remembered
 * (Me.offerPacks). Members who join a household with recipes never get here.
 */
export default function ChoosePacks() {
  const { t } = useTranslation();
  const packs = usePacks();
  const add = useAddPacks();
  const skip = useSkipPacks();
  const [chosen, setChosen] = useState<string[]>([]);

  const list = packs.data ?? [];
  const recipes = list.filter((p) => chosen.includes(p.id)).reduce((n, p) => n + p.recipeCount, 0);
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const addChosen = () =>
    add.mutate(chosen, {
      // The library, with a word on where its recipes came from.
      onSuccess: () => router.replace({ pathname: '/recetas', params: { fromPacks: '1' } }),
    });
  const startEmpty = () => skip.mutate(undefined, { onSuccess: () => router.replace('/recetas') });

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ gap: 8 }}>
          <Text style={styles.eyebrow}>{t('packs.picker.eyebrow')}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {t('packs.picker.title')}
          </Text>
          <Text style={text.lead}>{t('packs.picker.lead')}</Text>
        </View>
        <View style={{ gap: 12 }}>
          {list.map((pack) => (
            <PackCard key={pack.id} pack={pack} chosen={chosen.includes(pack.id)} onPress={() => toggle(pack.id)} />
          ))}
        </View>
        {add.isError || skip.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        {chosen.length ? (
          <Button
            label={t('packs.picker.add', { count: chosen.length, recipes: t('packs.recipeCount', { count: recipes }) })}
            icon={Plus}
            busy={add.isPending}
            onPress={addChosen}
          />
        ) : (
          <View style={styles.none}>
            <Text style={[text.button, { color: colors.muted }]}>{t('packs.picker.choose')}</Text>
          </View>
        )}
        <Pressable onPress={startEmpty} disabled={skip.isPending || add.isPending} accessibilityRole="button" style={styles.skip}>
          <Text style={[text.label, { fontSize: 15 }]}>{t('packs.picker.skip')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 20, paddingTop: 8, paddingHorizontal: 20, paddingBottom: 24 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  footer: { gap: 4, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 8, borderTopWidth: 1.5, borderTopColor: colors.line, backgroundColor: colors.bg },
  none: { height: 52, borderRadius: 16, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  skip: { height: 44, alignItems: 'center', justifyContent: 'center' },
});
