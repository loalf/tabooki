import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDownUp, Camera, Check, ChevronRight, Globe, Heart, Leaf, Lightbulb, ListChecks, Music2, Play, Plus, Search, SlidersHorizontal, Sparkles, ThumbsUp, Timer, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NO_FILTERS, type RecipeFilters, type RecipeSummary, useMeaningSearch, useRecipes, useTagNames } from '@/api/library';
import { type Pack, usePacks } from '@/api/packs';
import { useOnMenu } from '@/api/plan';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { AddRecipeSheet, InboxBanner } from '@/components/library/AddRecipe';
import { FiltersSheet, SortSheet } from '@/components/library/FiltersSheet';
import { RecipeCard } from '@/components/library/RecipeCard';
import { Rediscover } from '@/components/library/Rediscover';
import { PackCard } from '@/components/packs/PackCard';
import { Sello } from '@/components/Sello';
import { chosenCount, type Filters, fits, NO_CHOICE, passes, quick, type Sort, sortRecipes, vegetarian } from '@/lib/filters';
import { formatNames, formatNumber } from '@/lib/format';
import { useDebounced } from '@/lib/useDebounced';
import { colors, fonts, tappable, text } from '@/theme';

/**
 * "v3 · Recetas": the household's recipes. Search by words (and by meaning, "Cerca de lo que
 * buscas"), filter, sort; save a new link with +. As in the web app's LibraryPage, favourites and
 * "to review" go to the API with the words, the other filters are checked on the loaded library.
 */
export default function Library() {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const q = useDebounced(query);
  const [filters, setFilters] = useState<Filters>(NO_CHOICE);
  const [sort, setSort] = useState<Sort>('recent');
  const [sheet, setSheet] = useState<'add' | 'filters' | 'sort' | null>(null);
  const [addText, setAddText] = useState<string | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const onMenu = useOnMenu();
  const allTags = useTagNames();
  // Right after the picker (empezar.tsx): which packs the recipes came from, said once.
  const { fromPacks } = useLocalSearchParams<{ fromPacks?: string }>();

  const apiFilters: RecipeFilters = { q, tags: filters.tags, favorite: filters.favorite, needsReview: filters.review };
  const recipes = useRecipes(apiFilters);
  const library = useRecipes(NO_FILTERS);
  const all = library.data ?? [];
  const shown = (recipes.data ?? []).filter((r) => passes(r, filters));
  const words = q.trim();
  const chosen = chosenCount(filters);
  const filtering = Boolean(words || chosen);

  // By meaning: what the words don't find, from the library without the words but with the other filters.
  const meaning = useMeaningSearch(q);
  const unworded = useRecipes({ ...apiFilters, q: '' });
  const closeBy = useMemo(() => {
    const byId = new Map((unworded.data ?? []).map((r) => [r.id, r]));
    const shownIds = new Set(shown.map((r) => r.id));
    return (meaning.data ?? [])
      .map((found) => byId.get(found.id))
      .filter((r): r is RecipeSummary => r !== undefined && !shownIds.has(r.id) && passes(r, filters));
  }, [meaning.data, unworded.data, shown, filters]);

  // The packs its recipes came from, for "De dónde vienen".
  const originPacks = [...new Map(all.filter((r) => r.fromPack).map((r) => [r.fromPack!.id, r.fromPack!])).values()];

  // Only once the household has said what it likes (recipes then say what they have against it).
  const hasTaste = all.some((r) => r.tasteConflicts != null);
  const counts = {
    favorite: all.filter((r) => r.favorite).length,
    fits: hasTaste ? all.filter(fits).length : null,
    quick: all.filter(quick).length,
    vegetarian: all.filter(vegetarian).length,
    review: all.filter((r) => r.needsReview).length,
  };
  const toggle = (key: 'favorite' | 'fits' | 'quick' | 'vegetarian' | 'review') => setFilters({ ...filters, [key]: !filters[key] });
  const number = (n: number) => formatNumber(n, i18n.language);

  // The row: what's narrowing the list first (each with its ×), then the shortcuts not in use.
  type Shortcut = { key: 'favorite' | 'fits' | 'quick' | 'vegetarian' | 'review'; icon: typeof Heart; label: string; on: boolean };
  const shortcuts: Shortcut[] = [
    { key: 'favorite', icon: Heart, label: t('library.favorites'), on: filters.favorite },
    ...(counts.fits !== null ? [{ key: 'fits' as const, icon: Sparkles, label: t('library.fitsShort'), on: filters.fits }] : []),
    { key: 'quick', icon: Timer, label: t('library.quick'), on: filters.quick },
    { key: 'vegetarian', icon: Leaf, label: t('library.vegetarianPlural'), on: filters.vegetarian },
    ...(counts.review > 0 || filters.review ? [{ key: 'review' as const, icon: ListChecks, label: t('library.toReviewCount', { count: counts.review }), on: filters.review }] : []),
  ] as Shortcut[];
  const extraChosen = [
    ...(filters.heavy ? [{ key: 'heavy', label: t(filters.heavy === 'light' ? 'library.lightPlural' : 'library.heartyPlural'), remove: () => setFilters({ ...filters, heavy: null }) }] : []),
    ...(filters.kcal !== null ? [{ key: 'kcal', label: t('library.more.kcalMax', { kcal: number(filters.kcal) }), remove: () => setFilters({ ...filters, kcal: null }) }] : []),
    ...(filters.protein !== null
      ? [{ key: 'protein', label: t('library.more.proteinChosen', { grams: number(filters.protein) }), remove: () => setFilters({ ...filters, protein: null }) }]
      : []),
    ...(filters.spice !== null ? [{ key: 'spice', label: t(`library.more.spice_${filters.spice}`), remove: () => setFilters({ ...filters, spice: null }) }] : []),
    ...filters.without.map((a) => ({
      key: `without:${a}`,
      label: t('library.more.withoutOne', { allergen: t(`recipe.allergen.${a}`) }),
      remove: () => setFilters({ ...filters, without: filters.without.filter((x) => x !== a) }),
    })),
    ...(filters.origin !== null
      ? [{ key: 'origin', label: filters.origin === 'own' ? t('library.filtersSheet.own') : (originPacks.find((p) => p.id === filters.origin)?.title ?? ''), remove: () => setFilters({ ...filters, origin: null }) }]
      : []),
    ...filters.tags.map((tag) => ({ key: `tag:${tag}`, label: tag, remove: () => setFilters({ ...filters, tags: filters.tags.filter((x) => x !== tag) }) })),
  ];

  const openAdd = (initial?: string) => {
    setAddText(initial);
    setSheet('add');
  };
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([recipes.refetch(), library.refetch()]);
    setRefreshing(false);
  };

  const emptyLibrary = library.isSuccess && all.length === 0;
  const packs = usePacks(emptyLibrary || fromPacks === '1');

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.action} colors={[colors.action]} />}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title} accessibilityRole="header">
              {t('library.title')}
            </Text>
            <Text style={styles.count}>{library.isSuccess ? (all.length ? t('library.count', { count: all.length }) : t('library.none')) : ' '}</Text>
          </View>
          {!emptyLibrary ? (
            <Pressable
              onPress={() => openAdd()}
              accessibilityRole="button"
              accessibilityLabel={t('library.add.title')}
              style={({ pressed }) => [styles.fab, pressed && styles.pressed]}>
              <Plus size={24} color={colors.onAction} strokeWidth={2.5} />
            </Pressable>
          ) : null}
        </View>

        <InboxBanner onOpen={() => openAdd()} />
        {fromPacks === '1' && !emptyLibrary ? <FromPacksBanner packs={(packs.data ?? []).filter((p) => p.added)} /> : null}

        {emptyLibrary ? (
          <EmptyLibrary onAdd={() => openAdd()} packs={packs.data ?? []} />
        ) : (
          <>
            <View style={styles.searchRow}>
              <View style={[styles.search, (focused || query) && styles.searchActive]}>
                <Search size={18} color={colors.muted} strokeWidth={2.25} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  placeholder={t('library.search')}
                  placeholderTextColor={colors.muted}
                  returnKeyType="search"
                  autoCorrect={false}
                  style={styles.searchInput}
                  accessibilityLabel={t('library.search')}
                />
                {query ? (
                  <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel={t('library.clearSearch')} style={styles.clear} hitSlop={6}>
                    <X size={14} color={colors.ink} strokeWidth={2.5} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                onPress={() => setSheet('filters')}
                accessibilityRole="button"
                accessibilityLabel={chosen ? `${t('library.filters')} · ${chosen}` : t('library.filters')}
                style={styles.filterButton}>
                <SlidersHorizontal size={18} color={colors.ink} strokeWidth={2.25} />
                {chosen ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{chosen}</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>

            {focused || query ? (
              <View style={styles.hint}>
                <Lightbulb size={14} color={colors.muted} strokeWidth={2.25} />
                <Text style={[text.small, { color: colors.muted }]}>{t('library.searchHint')}</Text>
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
                {shortcuts
                  .filter((s) => s.on)
                  .map((s) => (
                    <Chip key={s.key} label={s.label} on removable onPress={() => toggle(s.key)} accessibilityLabel={t('library.removeFilter', { name: s.label })} />
                  ))}
                {extraChosen.map((f) => (
                  <Chip key={f.key} label={f.label} on removable onPress={f.remove} accessibilityLabel={t('library.removeFilter', { name: f.label })} />
                ))}
                {shortcuts
                  .filter((s) => !s.on)
                  .map((s) => (
                    <Chip key={s.key} label={s.label} icon={s.icon} iconColor={s.key === 'review' ? colors.action : undefined} onPress={() => toggle(s.key)} />
                  ))}
              </ScrollView>
            )}

            {recipes.isPending ? (
              <Grid recipes={[]} onMenu={onMenu} skeleton />
            ) : recipes.isError ? (
              <Text style={text.lead}>{t('library.loadError')}</Text>
            ) : words ? (
              <>
                <Text style={styles.section} accessibilityRole="header">
                  {shown.length ? t('library.resultsFor', { count: shown.length, q: words }) : t('library.noneFor', { q: words })}
                </Text>
                {shown.length ? <Grid recipes={sortRecipes(shown, sort, i18n.language)} onMenu={onMenu} /> : null}
                {closeBy.length ? <CloseBy recipes={closeBy} onMenu={onMenu} hint={shown.length ? t('library.closeBy.hint') : t('library.closeBy.hintNone', { q: words })} /> : null}
                {!shown.length ? (
                  <View style={{ gap: 10, alignItems: 'flex-start' }}>
                    <Text style={[text.label, { fontSize: 14 }]}>{t('library.elsewhere')}</Text>
                    <Pressable onPress={() => openAdd()} accessibilityRole="button" style={styles.outline}>
                      <Plus size={16} color={colors.ink} strokeWidth={2.5} />
                      <Text style={text.label}>{t('library.addOf', { q: words })}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                {!filtering ? <Rediscover where="library" /> : null}
                <View style={styles.gridHead}>
                  <Text style={styles.section} accessibilityRole="header">
                    {filtering ? t('library.results', { count: shown.length }) : t('library.all')}
                  </Text>
                  <Pressable onPress={() => setSheet('sort')} accessibilityRole="button" accessibilityLabel={t('library.sort.label')} style={styles.sort} hitSlop={8}>
                    <ArrowDownUp size={14} color={colors.ink} strokeWidth={2.25} />
                    <Text style={text.label}>{t(`library.sort.${sort}`)}</Text>
                  </Pressable>
                </View>
                {shown.length ? (
                  <Grid recipes={sortRecipes(shown, sort, i18n.language)} onMenu={onMenu} />
                ) : (
                  <View style={{ gap: 10, alignItems: 'flex-start' }}>
                    <Text style={text.lead}>{t('library.noMatchesHint')}</Text>
                    <Button label={t('library.clearFilters')} tone="secondary" height={44} onPress={() => setFilters(NO_CHOICE)} />
                  </View>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      <AddRecipeSheet open={sheet === 'add'} onClose={() => setSheet(null)} initialText={addText} />
      <FiltersSheet
        open={sheet === 'filters'}
        onClose={() => setSheet(null)}
        filters={filters}
        onChange={setFilters}
        counts={counts}
        allTags={allTags}
        packs={originPacks}
        shown={shown.length}
        total={all.length}
      />
      <SortSheet open={sheet === 'sort'} onClose={() => setSheet(null)} sort={sort} onChange={setSort} />
    </SafeAreaView>
  );
}

/** Two columns of recipe cards (or their grey shapes while loading). */
function Grid({ recipes, onMenu, skeleton = false }: { recipes: RecipeSummary[]; onMenu: ReadonlyMap<string, string>; skeleton?: boolean }) {
  const rows: (RecipeSummary | null)[][] = [];
  const items: (RecipeSummary | null)[] = skeleton ? [null, null, null, null] : recipes;
  for (let i = 0; i < items.length; i += 2) rows.push([items[i], items[i + 1] ?? null]);
  return (
    <View style={{ gap: 18 }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 16 }}>
          {row.map((recipe, j) =>
            recipe ? (
              <RecipeCard key={recipe.id} recipe={recipe} onMenu={onMenu.get(recipe.id!)} />
            ) : skeleton ? (
              <View key={j} style={{ flex: 1, gap: 8 }}>
                <View style={styles.skeletonPhoto} />
                <View style={styles.skeletonLine} />
              </View>
            ) : (
              <View key={j} style={{ flex: 1 }} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

/** "Cerca de lo que buscas": found by meaning rather than by the words. */
function CloseBy({ recipes, onMenu, hint }: { recipes: RecipeSummary[]; onMenu: ReadonlyMap<string, string>; hint: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.closeBy}>
      <View style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Sparkles size={18} color={colors.action} strokeWidth={2.25} />
          <Text style={styles.closeTitle} accessibilityRole="header">
            {t('library.closeBy.title')}
          </Text>
        </View>
        <Text style={[text.small, { color: colors.muted }]}>{hint}</Text>
      </View>
      <Grid recipes={recipes} onMenu={onMenu} />
    </View>
  );
}

/** "Recetas · recién llenas": right after adding packs, where the new recipes came from. */
function FromPacksBanner({ packs }: { packs: Pack[] }) {
  const { t, i18n } = useTranslation();
  if (!packs.length) return null;
  const recipes = packs.reduce((n, p) => n + p.recipeCount, 0);
  return (
    <Pressable onPress={() => router.push('/recetas/packs')} accessibilityRole="button" style={styles.fromPacks}>
      <View style={styles.fromPacksTick}>
        <Check size={15} color={colors.onAction} strokeWidth={3} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[text.label, { fontSize: 13 }]}>{t('library.fromPacks.title', { recipes: t('packs.recipeCount', { count: recipes }), count: packs.length })}</Text>
        <Text style={[text.small, { fontSize: 12, color: colors.muted }]} numberOfLines={1}>
          {formatNames(packs.map((p) => p.title), i18n.language)}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

/**
 * "v3 · Recetas · vacía": nothing saved yet. With packs to start with, two of them next to saving
 * a link ("Recetas · vacía · con packs"); without, how saving a link works.
 */
function EmptyLibrary({ onAdd, packs }: { onAdd: () => void; packs: Pack[] }) {
  const { t } = useTranslation();
  if (packs.length) {
    return (
      <View style={{ gap: 16 }}>
        <View style={{ gap: 12, alignItems: 'center', paddingTop: 4 }}>
          <Sello size={64} />
          <Text style={[styles.title, { fontSize: 22, lineHeight: 32, textAlign: 'center' }]}>{t('library.empty.title')}</Text>
          <Text style={[text.lead, { textAlign: 'center', paddingHorizontal: 12 }]}>{t('library.empty.leadPacks')}</Text>
        </View>
        <View style={{ gap: 10 }}>
          <View style={styles.gridHead}>
            <Text style={styles.section} accessibilityRole="header">
              {t('library.empty.packs')}
            </Text>
            {packs.length > 2 ? (
              <Pressable onPress={() => router.push('/recetas/packs')} accessibilityRole="button" hitSlop={8}>
                <Text style={text.label}>{t('library.empty.allPacks', { count: packs.length })}</Text>
              </Pressable>
            ) : null}
          </View>
          {packs.slice(0, 2).map((pack) => (
            <PackCard key={pack.id} pack={pack} onPress={() => router.push({ pathname: '/recetas/packs/[id]', params: { id: pack.id } })} />
          ))}
        </View>
        <Button label={t('library.empty.cta')} icon={Plus} onPress={onAdd} style={{ marginTop: 4 }} />
      </View>
    );
  }
  const steps = [
    { title: t('library.empty.step1'), icons: true },
    { title: t('library.empty.step2'), sub: t('library.empty.step2Sub') },
    { title: t('library.empty.step3'), sub: t('library.empty.step3Sub') },
  ];
  return (
    <View style={{ gap: 20, alignItems: 'center', paddingTop: 8 }}>
      <Sello size={64} />
      <Text style={[styles.title, { fontSize: 26, lineHeight: 34, textAlign: 'center' }]}>{t('library.empty.title')}</Text>
      <Text style={[text.lead, { textAlign: 'center', paddingHorizontal: 12 }]}>{t('library.empty.lead')}</Text>
      <View style={styles.steps}>
        {steps.map((step, i) => (
          <View key={i} style={[styles.step, i < steps.length - 1 && styles.stepDivider]}>
            <View style={styles.stepNum}>
              <Text style={styles.stepNumText}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[text.label, { fontSize: 15 }]}>{step.title}</Text>
              {step.icons ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[Camera, Music2, Play, ThumbsUp, Globe].map((Icon, j) => (
                    <Icon key={j} size={16} color={colors.muted} strokeWidth={2.1} />
                  ))}
                </View>
              ) : (
                <Text style={[text.small, { color: colors.muted }]}>{step.sub}</Text>
              )}
            </View>
          </View>
        ))}
      </View>
      <Button label={t('library.empty.cta')} icon={Plus} onPress={onAdd} style={{ alignSelf: 'stretch' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 16, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 42, color: colors.ink },
  count: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted },
  fab: { ...tappable(), width: 48, height: 48, borderRadius: 24, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ translateY: 3 }], boxShadow: `0 0 0 ${colors.ink}` },
  searchRow: { flexDirection: 'row', gap: 10 },
  search: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 8,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 16,
  },
  searchActive: { borderColor: colors.action, borderWidth: 2 },
  searchInput: { flex: 1, height: '100%', fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, padding: 0 },
  clear: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  filterButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -8,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.action,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.onAction },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 },
  bleed: { marginHorizontal: -20 },
  chips: { gap: 8, paddingHorizontal: 20 },
  section: { fontFamily: fonts.display, fontSize: 17, lineHeight: 25, color: colors.ink },
  gridHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  closeBy: { gap: 14, padding: 16, borderRadius: 20, backgroundColor: colors.sunk },
  closeTitle: { fontFamily: fonts.display, fontSize: 18, lineHeight: 26, color: colors.ink },
  outline: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
  },
  skeletonPhoto: { height: 128, borderRadius: 18, backgroundColor: colors.sunk },
  skeletonLine: { height: 14, width: '70%', borderRadius: 7, backgroundColor: colors.sunk },
  steps: { alignSelf: 'stretch', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  stepDivider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  stepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.onAction },
  fromPacks: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 10, borderRadius: 14, backgroundColor: colors.tint },
  fromPacksTick: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
});
