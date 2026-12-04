import { Check, ChevronRight, Package } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Pack } from '@/api/packs';
import { Thumbnail } from '@/components/Thumbnail';
import { colors, fonts } from '@/theme';

/**
 * "Packs/Tarjeta" in the design (page Packs): a pack in a list. In the picker after sign-up it is
 * ticked (`chosen`); elsewhere a tap opens it, and those the household has say "Añadido".
 */
export function PackCard({ pack, chosen, onPress }: { pack: Pack; chosen?: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const picking = chosen !== undefined;
  const count = t('packs.recipeCount', { count: pack.recipeCount });
  const otherLanguage = pack.language !== undefined && pack.language !== t('packs.languageCode');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={picking ? 'checkbox' : 'button'}
      accessibilityState={picking ? { checked: chosen } : undefined}
      accessibilityLabel={`${pack.title}. ${count}${pack.added ? `. ${t('packs.added')}` : ''}`}
      style={({ pressed }) => [styles.card, chosen && styles.chosen, pressed && { opacity: 0.85 }]}>
      <Thumbnail src={pack.cover} style={styles.cover} />
      <View style={styles.text}>
        <Text style={styles.title}>{pack.title}</Text>
        {pack.description ? <Text style={styles.description}>{pack.description}</Text> : null}
        <View style={styles.meta}>
          <Package size={13} color={colors.muted} strokeWidth={2.25} />
          <Text style={styles.metaText}>
            {count}
            {otherLanguage ? ` · ${t(`packs.inLanguage.${pack.language}`)}` : ''}
          </Text>
          {pack.added && !picking ? (
            <>
              <Text style={styles.metaText}>·</Text>
              <Check size={12} color={colors.action} strokeWidth={2.75} />
              <Text style={[styles.metaText, { color: colors.action }]}>{t('packs.added')}</Text>
            </>
          ) : null}
        </View>
      </View>
      {picking ? (
        <View style={[styles.tick, chosen && styles.tickOn]}>{chosen ? <Check size={15} color={colors.onAction} strokeWidth={3} /> : null}</View>
      ) : (
        <ChevronRight size={16} color={colors.muted} strokeWidth={2.25} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chosen: { backgroundColor: colors.tint, borderColor: colors.action, borderWidth: 2, padding: 11.5 },
  cover: { width: 80, height: 80, borderRadius: 14, borderWidth: 1.5, borderColor: colors.ink },
  text: { flex: 1, gap: 3 },
  title: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  description: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.muted },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 },
  metaText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.muted },
  tick: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.action },
});
