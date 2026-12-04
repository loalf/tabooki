import { router } from 'expo-router';

import { useRecipeHref } from '@/components/recipe/open';
import { Heart, ListChecks, ShieldAlert, Package } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { RecipeSummary } from '@/api/library';
import { Thumbnail } from '@/components/Thumbnail';
import { misfit, notesReason } from '@/lib/taste';
import { colors, fonts } from '@/theme';

import { OnMenuBadge, PlatformIcon } from './bits';

/**
 * A recipe in the library grid (the cards under "Todas"): photo with "Menú · hoy" or "Revisar"
 * and a heart when it's a favourite; title; where it's from, time, rating and kcal. A recipe that
 * goes against the household's tastes is dimmed and says why.
 */
export function RecipeCard({ recipe, onMenu }: { recipe: RecipeSummary; onMenu?: string }) {
  const { t, i18n } = useTranslation();
  const recipeHref = useRecipeHref();
  const bad = misfit(recipe.tasteConflicts, t, i18n.language);
  const poorly = !bad && recipe.notesFit?.fit === 'poor' ? notesReason(recipe.notesFit, i18n.language) : null;
  const meta = [
    recipe.totalMinutes != null ? t('today.minutes', { count: recipe.totalMinutes }) : null,
    recipe.rating != null ? `★ ${recipe.rating}` : null,
    recipe.nutrition ? `${recipe.nutrition.kcal} kcal` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable style={styles.card} onPress={() => router.push(recipeHref(recipe.id!))} accessibilityRole="link" accessibilityLabel={recipe.title}>
      <View>
        <Thumbnail src={recipe.source?.thumbnail} style={[styles.photo, bad && { opacity: 0.55 }]} />
        <View style={styles.badges}>
          {onMenu ? (
            <OnMenuBadge date={onMenu} />
          ) : recipe.needsReview ? (
            <View style={styles.review}>
              <ListChecks size={12} color={colors.ink} strokeWidth={2.25} />
              <Text style={styles.reviewText}>{t('library.reviewBadge')}</Text>
            </View>
          ) : null}
        </View>
        {recipe.favorite ? (
          <View style={styles.heart} accessibilityLabel={t('recipe.favorite')}>
            <Heart size={15} color={colors.action} fill={colors.action} strokeWidth={2.25} />
          </View>
        ) : null}
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={2}>
          {recipe.title}
        </Text>
        {bad ? (
          <View style={styles.misfit}>
            {bad.firm ? <ShieldAlert size={12} color={colors.action} strokeWidth={2.25} /> : null}
            <Text style={[styles.meta, { flex: 1 }, bad.firm && { color: colors.action, fontFamily: fonts.uiBold }]} numberOfLines={2}>
              {bad.text}
            </Text>
          </View>
        ) : poorly ? (
          <Text style={styles.meta} numberOfLines={2}>
            {poorly}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          {/* A pack's recipe shows the package where its own show where they came from. */}
          {recipe.fromPack ? <Package size={13} color={colors.muted} strokeWidth={2.25} /> : recipe.source ? <PlatformIcon platform={recipe.source.platform} /> : null}
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, gap: 8 },
  photo: { height: 128, width: '100%', borderRadius: 18, borderWidth: 2, borderColor: colors.ink },
  badges: { position: 'absolute', top: 10, left: 10 },
  review: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10, backgroundColor: colors.yolk },
  reviewText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, color: colors.ink },
  heart: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { gap: 3, paddingHorizontal: 2 },
  title: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 18, color: colors.ink },
  misfit: { flexDirection: 'row', gap: 4, alignItems: 'flex-start' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  meta: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
});
