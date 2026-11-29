import { router } from 'expo-router';
import { ArrowLeft, ChevronRight, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type HouseholdIngredient, ingredientName, useIngredients } from '@/api/ingredients';
import { backToAccount } from '@/components/AccountSheet';
import { Chip } from '@/components/Chip';
import { capitalize } from '@/lib/shopping';
import { colors, fonts, text } from '@/theme';

type Show = 'all' | 'unknown' | 'corrected';

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * "v3 · Ingredientes", from the account sheet: every ingredient the household's recipes use, with
 * its calories and allergens, to check what Tabooki knows and fix it. Those without data yet, or
 * fixed by hand, a tap away.
 */
export default function Ingredients() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const ingredients = useIngredients();
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');

  const used = (ingredients.data ?? [])
    .filter((i) => (i.recipeCount ?? 0) > 0)
    .map((ingredient) => ({ ingredient, name: capitalize(ingredientName(ingredient, i18n.language), i18n.language) }));
  const unknown = used.filter(({ ingredient }) => !ingredient.food?.described);
  const corrected = used.filter(({ ingredient }) => ingredient.food?.edited);
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const shown = (show === 'unknown' ? unknown : show === 'corrected' ? corrected : used)
    .filter(({ ingredient, name }) => {
      const haystack = normalize(`${name} ${ingredient.canonicalKey?.replaceAll('_', ' ')} ${ingredient.food?.key?.replaceAll('_', ' ') ?? ''}`);
      return words.every((w) => haystack.includes(w));
    })
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language));

  const header = (
    <View style={{ gap: 16, paddingBottom: 14 }}>
      <Pressable onPress={backToAccount} style={styles.back} hitSlop={8} accessibilityRole="button">
        <ArrowLeft size={20} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.backText}>{t('account.title')}</Text>
      </Pressable>
      <Text style={styles.title} accessibilityRole="header">
        {t('ingredients.title')}
      </Text>
      {ingredients.data ? <Text style={styles.intro}>{t('ingredients.v3.intro', { count: used.length })}</Text> : null}
      <View style={styles.search}>
        <Search size={20} color={colors.muted} strokeWidth={2.25} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('ingredients.search')}
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
          accessibilityLabel={t('ingredients.search')}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('library.clearSearch')}>
            <X size={18} color={colors.muted} strokeWidth={2.25} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.chips}>
        <Chip label={t('ingredients.v3.all')} on={show === 'all'} onPress={() => setShow('all')} />
        {unknown.length ? <Chip label={t('ingredients.v3.unknown', { count: unknown.length })} on={show === 'unknown'} onPress={() => setShow(show === 'unknown' ? 'all' : 'unknown')} /> : null}
        {corrected.length ? <Chip label={t('ingredients.v3.corrected', { count: corrected.length })} on={show === 'corrected'} onPress={() => setShow(show === 'corrected' ? 'all' : 'corrected')} /> : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <FlatList
        data={ingredients.data ? shown : []}
        keyExtractor={({ ingredient }) => ingredient.id!}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item, index }) => <Row ingredient={item.ingredient} name={item.name} first={index === 0} last={index === shown.length - 1} />}
        ListEmptyComponent={
          ingredients.isPending ? (
            <ActivityIndicator color={colors.muted} style={{ marginTop: 30 }} />
          ) : (
            <Text style={[text.lead, { paddingTop: 8 }]}>{ingredients.isError ? t('ingredients.loadError') : query ? t('ingredients.noMatches') : t('ingredients.empty')}</Text>
          )
        }
      />
    </View>
  );
}

/** One ingredient: name ("otro alimento" when it points at another food), how many recipes, allergens; its calories. */
function Row({ ingredient, name, first, last }: { ingredient: HouseholdIngredient; name: string; first: boolean; last: boolean }) {
  const { t, i18n } = useTranslation();
  const food = ingredient.food;
  const known = Boolean(food?.described);
  const elsewhere = food != null && food.key !== ingredient.canonicalKey;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/ingredientes/[id]', params: { id: ingredient.id! } })}
      style={({ pressed }) => [styles.row, first && styles.rowFirst, last && styles.rowLast, !first && styles.divider, pressed && { backgroundColor: colors.sunk }]}
      accessibilityRole="button">
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.line}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {elsewhere ? <Text style={styles.other}>{t('ingredients.repointed')}</Text> : null}
        </View>
        <View style={styles.line}>
          <Text style={styles.count}>{t('ingredients.recipes', { count: ingredient.recipeCount ?? 0 })}</Text>
          {known
            ? food?.allergens?.map((a) => (
                <Text key={a} style={styles.allergen}>
                  {t(`recipe.allergen.${a}`)}
                </Text>
              ))
            : null}
        </View>
      </View>
      {known && food?.kcal != null ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.kcal}>{new Intl.NumberFormat(i18n.language).format(Math.round(food.kcal))} kcal</Text>
          <Text style={styles.per}>{t('ingredients.v3.per100')}</Text>
        </View>
      ) : !known ? (
        <Text style={styles.unknown}>{t('ingredients.v3.unknownBadge')}</Text>
      ) : null}
      <ChevronRight size={18} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 36 },
  backText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 42, color: colors.ink, marginTop: -4 },
  intro: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 23, color: colors.muted, marginTop: -4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, paddingHorizontal: 16, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  searchInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 16, color: colors.ink, paddingVertical: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, paddingLeft: 16, paddingRight: 12, backgroundColor: colors.surface, borderLeftWidth: 1.5, borderRightWidth: 1.5, borderColor: colors.line },
  rowFirst: { borderTopWidth: 1.5, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  rowLast: { borderBottomWidth: 1.5, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink, flexShrink: 1 },
  other: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.ink, backgroundColor: colors.sunk, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  count: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.muted },
  allergen: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.action, borderWidth: 1.5, borderColor: colors.action, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8 },
  kcal: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 20, color: colors.ink, fontVariant: ['tabular-nums'] },
  per: { fontFamily: fonts.uiMedium, fontSize: 11, lineHeight: 15, color: colors.muted },
  unknown: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 16, color: colors.ink, backgroundColor: colors.yolk, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: 'hidden' },
});
