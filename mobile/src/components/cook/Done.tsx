import { ArrowRight, BookOpen, Check, Star, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Recipe, useUpdateRecipe } from '@/api/library';
import { useUpdateMeal } from '@/api/plan';
import { Button } from '@/components/Button';
import { Sello } from '@/components/Sello';
import { toast } from '@/lib/toast';
import { colors, fonts } from '@/theme';

/**
 * "v3 · Cocinar · ¡a disfrutar!": how did it turn out? From the menu the rating goes to that meal
 * (and so to the recipe), else to the recipe. Saved on "Guardar y salir"; no stars, nothing saved.
 * In a meal of two dishes each is rated on its own (`field`), and while the other isn't done yet
 * the way on is "Seguir con …" (`next`), which saves this one's stars first.
 */
export function Done({
  recipe,
  servings,
  meal,
  field = 'rating',
  next,
  onExit,
  onRecipe,
}: {
  recipe: Recipe;
  servings: number;
  meal: { planId: string; entry: string } | null;
  field?: 'rating' | 'sideRating';
  next?: { title: string; go: () => void };
  onExit: () => void;
  onRecipe: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [rating, setRating] = useState(0);
  const updateRecipe = useUpdateRecipe(recipe.id!);
  const updateMeal = useUpdateMeal();
  const saving = updateRecipe.isPending || updateMeal.isPending;

  const save = (then: () => void) => () => {
    if (!rating) return then();
    const options = { onSuccess: then, onError: () => toast({ title: t('cook.rateError'), tone: 'error' }) } as const;
    if (meal) updateMeal.mutate({ ...meal, [field]: rating }, options);
    else updateRecipe.mutate({ rating }, options);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
      <Pressable onPress={onExit} style={styles.close} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('cook.close')}>
        <X size={20} color={colors.ink} strokeWidth={2.25} />
      </Pressable>

      <View style={styles.body}>
        <Sello size={60} />
        <Text style={styles.title} accessibilityRole="header">
          {t('cook.done')}
        </Text>
        <Text style={styles.sub}>
          {recipe.title} · {t('today.servings', { count: servings })}
        </Text>
        <View style={styles.card}>
          <Text style={styles.ask}>{t('cook.howWasIt')}</Text>
          <View style={styles.stars} accessibilityRole="adjustable" accessibilityLabel={t('cook.howWasIt')} accessibilityValue={{ min: 0, max: 5, now: rating }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setRating(n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${n}/5`} accessibilityState={{ selected: n <= rating }}>
                <Star size={42} strokeWidth={2.25} color={n <= rating ? colors.yolk : colors.line} />
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{t('cook.rateHint')}</Text>
        </View>
      </View>

      <View style={{ gap: 12 }}>
        {next ? (
          <>
            <Button label={t('cook.continueWith', { dish: next.title })} icon={ArrowRight} onPress={save(next.go)} busy={saving} height={56} />
            <Button label={t('cook.saveExit')} icon={Check} tone="secondary" onPress={save(onExit)} disabled={saving} height={56} />
          </>
        ) : (
          <>
            <Button label={t('cook.saveExit')} icon={Check} onPress={save(onExit)} busy={saving} height={56} />
            <Button label={t('cook.backToRecipe')} icon={BookOpen} tone="secondary" onPress={onRecipe} disabled={saving} height={56} />
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 24 },
  title: { fontFamily: fonts.display, fontSize: 38, lineHeight: 50, color: colors.ink, marginTop: 12 },
  sub: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },
  card: { alignSelf: 'stretch', alignItems: 'center', gap: 14, marginTop: 16, marginHorizontal: 8, paddingVertical: 22, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  ask: { fontFamily: fonts.uiBold, fontSize: 18, lineHeight: 25, color: colors.ink },
  stars: { flexDirection: 'row', gap: 10 },
  hint: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted, textAlign: 'center' },
});
