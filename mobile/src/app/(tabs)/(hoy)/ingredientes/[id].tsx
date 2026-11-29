import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowLeftRight, BookMarked, ChevronRight, Flame, Pencil, Replace, Scale, ShieldAlert, ShieldCheck, Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { type FoodDetail, foodName, type IngredientDetail, ingredientName, useEstimateFood, useIngredient, useSuggestSubstitutes } from '@/api/ingredients';
import { CorrectSheet, RepointSheet, SubstitutesSheet } from '@/components/ingredients/Sheets';
import { Thumbnail } from '@/components/Thumbnail';
import { capitalize } from '@/lib/shopping';
import { colors, fonts, text } from '@/theme';

/** Thumbnails shown in "En 6 recetas" before "+2". */
const SHOWN = 4;

/**
 * "v3 · Ingrediente": the food an ingredient is (per 100 g, allergens, spice, weights), what can
 * stand in for it, and the recipes that use it. "¿Es otro alimento?" points it at another food;
 * "Corregir" and "Cambiar" fix the food by hand (shared with every household that cooks with it).
 */
export default function Ingredient() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const ingredient = useIngredient(id);

  return (
    <ScrollView style={[styles.screen, { marginTop: insets.top }]} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8} accessibilityRole="button">
        <ArrowLeft size={20} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.backText}>{t('ingredients.title')}</Text>
      </Pressable>
      {ingredient.data ? (
        <Detail ingredient={ingredient.data} />
      ) : ingredient.isError ? (
        <Text style={text.lead}>{ingredient.error instanceof ApiError && ingredient.error.status === 404 ? t('ingredients.notFound') : t('ingredients.loadError')}</Text>
      ) : (
        <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />
      )}
    </ScrollView>
  );
}

function Detail({ ingredient }: { ingredient: IngredientDetail }) {
  const { t, i18n } = useTranslation();
  const [sheet, setSheet] = useState<'repoint' | 'correct' | 'substitutes' | null>(null);
  const [allRecipes, setAllRecipes] = useState(false);
  const food = ingredient.food;
  const elsewhere = food != null && food.key !== ingredient.canonicalKey;
  const recipes = ingredient.recipes ?? [];
  const shown = allRecipes || recipes.length <= SHOWN + 1 ? recipes : recipes.slice(0, SHOWN);

  return (
    <>
      <View style={{ gap: 6 }}>
        <Text style={styles.title} accessibilityRole="header">
          {capitalize(ingredientName(ingredient, i18n.language), i18n.language)}
        </Text>
        <View style={styles.line}>
          <Text style={styles.is}>{food ? t('ingredients.v3.is', { food: foodName(food, i18n.language) }) : t('ingredients.noFood')}</Text>
          {elsewhere ? <Text style={styles.other}>{t('ingredients.repointed')}</Text> : null}
        </View>
      </View>

      <Pressable onPress={() => setSheet('repoint')} style={({ pressed }) => [styles.repoint, pressed && { backgroundColor: colors.sunk }]} accessibilityRole="button">
        <Replace size={20} color={colors.ink} strokeWidth={2} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{t('ingredients.repoint.title')}</Text>
          <Text style={styles.small}>{ingredient.keyFoodId ? t('ingredients.repoint.back', { key: ingredientName(ingredient, i18n.language) }) : t('ingredients.v3.repointHint')}</Text>
        </View>
        <ChevronRight size={18} color={colors.ink} strokeWidth={2.25} />
      </Pressable>

      {food ? <FoodCard food={food} onCorrect={() => setSheet('correct')} /> : null}
      {food?.described ? <Facts food={food} /> : null}
      {food?.described ? <Substitutes food={food} onChange={() => setSheet('substitutes')} /> : null}

      {recipes.length ? (
        <View style={{ gap: 12 }}>
          <Text style={styles.section}>{t('ingredients.v3.inRecipes', { count: recipes.length })}</Text>
          <View style={styles.thumbs}>
            {shown.map((recipe) => (
              <Pressable
                key={recipe.id}
                onPress={() => router.push({ pathname: '/receta/[id]', params: { id: recipe.id } })}
                accessibilityRole="link"
                accessibilityLabel={recipe.title}
                style={({ pressed }) => pressed && { opacity: 0.7 }}>
                <Thumbnail src={recipe.thumbnail} style={styles.thumb} />
              </Pressable>
            ))}
            {shown.length < recipes.length ? (
              <Pressable onPress={() => setAllRecipes(true)} style={[styles.thumb, styles.more]} accessibilityRole="button" accessibilityLabel={t('ingredients.v3.showAll')}>
                <Text style={styles.moreText}>+{recipes.length - shown.length}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <RepointSheet open={sheet === 'repoint'} ingredient={ingredient} onClose={() => setSheet(null)} />
      {food && sheet === 'correct' ? <CorrectSheet food={food} onClose={() => setSheet(null)} /> : null}
      {food && sheet === 'substitutes' ? <SubstitutesSheet food={food} onClose={() => setSheet(null)} /> : null}
    </>
  );
}

/** "POR 100 G · 139 kcal", the macros, and where the figures come from; "Corregir" to fix them. */
function FoodCard({ food, onCorrect }: { food: FoodDetail; onCorrect: () => void }) {
  const { t, i18n } = useTranslation();
  const estimate = useEstimateFood(food.id!);
  const number = (value: number, digits = 1) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits }).format(value);
  if (!food.described) {
    return (
      <View style={styles.pending}>
        <Text style={text.lead}>{t('ingredients.pending')}</Text>
      </View>
    );
  }
  const rows: { label: string; value: number | null | undefined; sub?: boolean; digits?: number }[] = [
    { label: t('recipe.nutrition.protein'), value: food.protein },
    { label: t('recipe.nutrition.carbs'), value: food.carbs },
    { label: t('recipe.nutrition.sugar'), value: food.sugar, sub: true },
    { label: t('recipe.nutrition.fat'), value: food.fat },
    { label: t('recipe.nutrition.saturatedFat'), value: food.saturatedFat, sub: true },
    { label: t('recipe.nutrition.fiber'), value: food.fiber },
    { label: t('recipe.nutrition.salt'), value: food.salt, digits: 2 },
  ];
  const source =
    food.edited && food.correctedAt
      ? t('ingredients.source.corrected', {
          who: food.correctedByName ?? t('ingredients.someone'),
          when: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(food.correctedAt)),
        })
      : food.source === 'bedca' || food.source === 'usda'
        ? [
            t(`ingredients.source.${food.source}Ref`, { food: food.sourceRef?.replace(/^\d+\s+/, '') ?? '' }),
            food.source === 'usda' ? t('ingredients.source.carbsWithoutFibre') : null,
            t('ingredients.source.saltFromSodium'),
            food.estimatedFields?.length
              ? t('ingredients.source.stillEstimated', { fields: food.estimatedFields.map((f) => (f === 'kcal' ? 'kcal' : t(`recipe.nutrition.${f}`).toLowerCase())).join(', ') })
              : null,
          ]
            .filter(Boolean)
            .join(' ')
        : t(`ingredients.source.${food.source ?? 'llm'}`);

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View>
          <Text style={styles.eyebrow}>{t('ingredients.v3.per100Title')}</Text>
          <View style={[styles.line, { alignItems: 'flex-end', gap: 5 }]}>
            <Text style={styles.kcal}>{food.kcal != null ? number(food.kcal, 0) : '–'}</Text>
            <Text style={styles.kcalUnit}>kcal</Text>
          </View>
        </View>
        <Pressable onPress={onCorrect} style={({ pressed }) => [styles.outline, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Pencil size={15} color={colors.ink} strokeWidth={2.25} />
          <Text style={styles.outlineText}>{t('ingredients.v3.correct')}</Text>
        </Pressable>
      </View>
      <View>
        {rows.map((row) => (
          <View key={row.label} style={[styles.macro, row.sub && styles.macroSub]}>
            <Text style={row.sub ? styles.subLabel : styles.label}>{row.label}</Text>
            <Text style={row.sub ? styles.subValue : styles.value}>{row.value != null ? `${number(row.value, row.digits ?? 1)} g` : '–'}</Text>
          </View>
        ))}
      </View>
      <View style={styles.source}>
        <BookMarked size={15} color={colors.muted} strokeWidth={2} style={{ marginTop: 2 }} />
        <Text style={[styles.small, { flex: 1 }]}>{source}</Text>
      </View>
      {food.edited ? (
        <Pressable onPress={() => estimate.mutate()} disabled={estimate.isPending} style={styles.undo} accessibilityRole="button">
          <Undo2 size={15} color={colors.ink} strokeWidth={2.25} />
          <Text style={styles.outlineText}>{t('ingredients.correct.undo')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Allergens, how spicy, and what a piece or a spoonful weighs. */
function Facts({ food }: { food: FoodDetail }) {
  const { t, i18n } = useTranslation();
  const grams = (value: number) => t('ingredients.v3.approx', { grams: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }).format(value) });
  const allergens = food.allergens ?? [];
  return (
    <View style={[styles.card, { gap: 14 }]}>
      <Fact
        icon={allergens.length ? ShieldAlert : ShieldCheck}
        iconColor={allergens.length ? colors.action : colors.ink}
        label={t('ingredients.v3.allergens')}
        value={allergens.length ? allergens.map((a) => t(`recipe.allergen.${a}`)).join(', ') : t('ingredients.v3.none')}
      />
      <Fact icon={Flame} label={t('ingredients.v3.spice')} value={t(`ingredients.v3.spice_${food.spice ?? 0}`)} />
      {food.density != null ? <Fact icon={Scale} label={t('ingredients.v3.spoon')} value={grams(food.density * 15)} /> : null}
      {food.gramsPerPiece != null ? <Fact icon={Scale} label={t('ingredients.v3.piece')} value={grams(food.gramsPerPiece)} /> : null}
    </View>
  );
}

function Fact({ icon: Icon, iconColor = colors.ink, label, value }: { icon: typeof Flame; iconColor?: string; label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Icon size={18} color={iconColor} strokeWidth={2} />
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

/** "Si no hay": what can stand in, best first, how much of it and a note; "Cambiar" to choose them. */
function Substitutes({ food, onChange }: { food: FoodDetail; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  const suggest = useSuggestSubstitutes(food.id!);
  const substitutes = food.substitutes ?? [];
  const ratio = (value: number) => `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value)}×`;
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.sectionHead}>
        <Text style={styles.section}>{t('ingredients.v3.ifNone')}</Text>
        <Pressable onPress={onChange} hitSlop={8} accessibilityRole="button">
          <Text style={styles.link}>{t('ingredients.substitutes.edit')}</Text>
        </Pressable>
      </View>
      {substitutes.length ? (
        substitutes.map((s) => (
          <View key={s.key} style={styles.substitute}>
            <ArrowLeftRight size={17} color={colors.ink} strokeWidth={2.25} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{s.name[lang]}</Text>
              {s.note ? <Text style={styles.small}>{s.note[lang]}</Text> : null}
            </View>
            <Text style={styles.ratio}>{ratio(s.ratio)}</Text>
          </View>
        ))
      ) : (
        <Text style={text.lead}>{t('ingredients.substitutes.none')}</Text>
      )}
      {food.substitutesChosenAt ? (
        <View style={[styles.line, { justifyContent: 'space-between' }]}>
          <Text style={[styles.small, { flex: 1 }]}>
            {t('ingredients.substitutes.chosen', {
              who: food.substitutesByName ?? t('ingredients.someone'),
              when: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(food.substitutesChosenAt)),
            })}
          </Text>
          <Pressable onPress={() => suggest.mutate()} disabled={suggest.isPending} hitSlop={6} accessibilityRole="button">
            <Text style={styles.link}>{t('ingredients.substitutes.undo')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 18 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 36 },
  backText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 42, color: colors.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  is: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.muted },
  other: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.ink, backgroundColor: colors.sunk, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  repoint: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 18, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.bg },
  card: { padding: 18, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  kcal: { fontFamily: fonts.uiBold, fontSize: 30, lineHeight: 36, color: colors.ink, fontVariant: ['tabular-nums'] },
  kcalUnit: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 26, color: colors.ink },
  outline: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  outlineText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  macro: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line },
  macroSub: { paddingLeft: 12, paddingVertical: 7 },
  label: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  value: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink, fontVariant: ['tabular-nums'] },
  subLabel: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  subValue: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted, fontVariant: ['tabular-nums'] },
  source: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  pending: { padding: 16, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.muted },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  factLabel: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.muted },
  factValue: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink, textAlign: 'right', flexShrink: 1 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  section: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  link: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  substitute: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  ratio: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.muted, fontVariant: ['tabular-nums'] },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumb: { width: 64, height: 64, borderRadius: 14, borderWidth: 1.5, borderColor: colors.ink },
  more: { backgroundColor: colors.sunk, borderColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
});
