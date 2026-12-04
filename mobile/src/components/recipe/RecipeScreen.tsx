import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowUpRight, CalendarCheck, CalendarPlus, Check, ChefHat, ChevronRight, Ellipsis, Heart, ListChecks, Package, Pencil, Plus, Star } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { type Ingredient, platformLabel, type Recipe as RecipeData, useRecipe, useUpdateRecipe } from '@/api/library';
import { useAddPacks, usePack } from '@/api/packs';
import { useOnMenu } from '@/api/plan';
import { Button } from '@/components/Button';
import { OnMenuBadge, PlatformIcon } from '@/components/library/bits';
import { HideSheet, ReportSheet } from '@/components/packs/PackRecipeSheets';
import { Contains, Facts, Ingredients, NutritionCard, Origin, Similar, Steps } from '@/components/recipe/Sections';
import { AddToMenuSheet, MoreSheet, OriginalTextSheet, SubstitutesSheet } from '@/components/recipe/Sheets';
import { Thumbnail } from '@/components/Thumbnail';
import { colors, fonts, text } from '@/theme';

const HERO = 300;

/** "v3 · Receta", in the Recetas stack or the Hoy one: back goes to where you came from. */
export function RecipeScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = useRecipe(id);
  const insets = useSafeAreaInsets();

  if (!recipe.data) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingHorizontal: 20, gap: 16 }]}>
        <RoundButton label={t('common.back')} onPress={() => router.back()}>
          <ArrowLeft size={19} color={colors.ink} strokeWidth={2.25} />
        </RoundButton>
        {recipe.isError ? (
          <Text style={text.lead}>{recipe.error instanceof ApiError && recipe.error.status === 404 ? t('recipe.notFound') : t('library.loadError')}</Text>
        ) : (
          <>
            <View style={{ height: 220, borderRadius: 22, backgroundColor: colors.sunk }} />
            <View style={{ height: 28, width: '70%', borderRadius: 10, backgroundColor: colors.sunk }} />
          </>
        )}
      </View>
    );
  }
  return <RecipeView recipe={recipe.data} />;
}

/**
 * The photo with back, heart and "…" over it; the recipe on a sheet that slides over the photo;
 * once the photo scrolls away, a bar with the title. "Al menú" and "Cocinar" stay at the bottom.
 * A recipe of a pack the household hasn't added ("Receta de un pack · sin añadir") is only read:
 * no heart, "…", "Más como esta" or "Avisar", and the bottom adds the pack.
 */
function RecipeView({ recipe }: { recipe: RecipeData }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const id = recipe.id!;
  const update = useUpdateRecipe(id);
  const onMenu = useOnMenu().get(id);
  const [servings, setServings] = useState(() => Math.min(50, Math.max(1, recipe.servings || 1)));
  const [sheet, setSheet] = useState<'more' | 'menu' | 'original' | 'hide' | 'report' | null>(null);
  const [substitutes, setSubstitutes] = useState<Ingredient | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const factor = servings / (recipe.servings || servings);
  const source = recipe.source;
  const hasPhoto = Boolean(source?.thumbnail);
  const canCook = (recipe.steps ?? []).length > 0 || (recipe.ingredients ?? []).length > 0;
  const preview = recipe.fromPack != null && !recipe.fromPack.added;

  const heart = (
    <Heart size={19} color={colors.action} fill={recipe.favorite ? colors.action : 'transparent'} strokeWidth={2.25} />
  );
  const toggleFavorite = () => update.mutate({ favorite: !recipe.favorite });

  return (
    <View style={styles.screen}>
      <ScrollView
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > (hasPhoto ? HERO - insets.top - 60 : 40))}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: 24 }}>
        {hasPhoto ? <Thumbnail src={source!.thumbnail} style={{ height: HERO + insets.top * 0.4, width: '100%' }} /> : <View style={{ height: insets.top + 64 }} />}
        <View style={[styles.body, hasPhoto ? { marginTop: -26 } : { borderTopWidth: 0, borderRadius: 0 }]}>
          {recipe.needsReview ? <Review recipe={recipe} /> : null}
          {recipe.fromPack ? (
            // A pack's recipe: the pack above the source, so the creator still gets the credit.
            <Pressable
              onPress={() => router.push({ pathname: '/recetas/packs/[id]', params: { id: recipe.fromPack!.id } })}
              accessibilityRole="button"
              style={[styles.chip, styles.fromPack]}>
              <Package size={15} color={colors.ink} strokeWidth={2.25} />
              <Text style={[styles.chipText, { fontSize: 13 }]}>{t('packs.recipe.fromPack', { pack: recipe.fromPack.title })}</Text>
              <ChevronRight size={14} color={colors.ink} strokeWidth={2.25} />
            </Pressable>
          ) : null}
          {source?.url ? (
            <Pressable onPress={() => Linking.openURL(source.url!)} style={[styles.row, { gap: 6, alignSelf: 'flex-start' }]} accessibilityRole="link">
              <PlatformIcon platform={source.platform} size={15} />
              <Text style={styles.source} numberOfLines={1}>
                {source.author
                  ? t('recipe.byOn', { author: source.author, site: platformLabel(source.platform, source.url) })
                  : t('recipe.openOn', { site: platformLabel(source.platform, source.url) })}
              </Text>
              <ArrowUpRight size={14} color={colors.muted} strokeWidth={2.25} />
            </Pressable>
          ) : null}
          <Text style={styles.title} accessibilityRole="header">
            {recipe.title}
          </Text>
          {onMenu || recipe.rating != null || recipe.planNext ? (
            <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
              {onMenu ? <OnMenuBadge date={onMenu} big /> : null}
              {recipe.rating != null ? (
                <View style={styles.chip} accessibilityLabel={t('plan.rated', { count: recipe.rating })}>
                  <Star size={13} color={colors.ink} fill={colors.yolk} strokeWidth={2.25} />
                  <Text style={styles.chipText}>{recipe.rating}</Text>
                </View>
              ) : null}
              {recipe.planNext ? (
                <View style={[styles.chip, { backgroundColor: colors.tint }]}>
                  <CalendarCheck size={13} color={colors.action} strokeWidth={2.25} />
                  <Text style={styles.chipText}>{t('menu.queued')}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <Facts recipe={recipe} />
          <Contains recipe={recipe} />
          <Ingredients recipe={recipe} servings={servings} onServings={setServings} onSubstitutes={setSubstitutes} />
          <Steps recipe={recipe} />
          {recipe.nutrition ? <NutritionCard nutrition={recipe.nutrition} /> : null}
          {preview ? null : <Similar id={id} />}
          <Origin recipe={recipe} onOriginal={() => setSheet('original')} onReextract={() => setSheet('more')} onReport={preview ? undefined : () => setSheet('report')} />
        </View>
      </ScrollView>

      {/* Over the photo: round buttons; once it's gone, a bar with the title. */}
      {scrolled || !hasPhoto ? (
        <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
            <ArrowLeft size={22} color={colors.ink} strokeWidth={2.25} />
          </Pressable>
          <Text style={styles.barTitle} numberOfLines={1}>
            {scrolled ? recipe.title : ''}
          </Text>
          {preview ? null : (
            <>
              <Pressable onPress={toggleFavorite} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('recipe.favorite')} accessibilityState={{ selected: recipe.favorite }}>
                {heart}
              </Pressable>
              <Pressable onPress={() => setSheet('more')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('recipe.more')}>
                <Ellipsis size={22} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <View style={[styles.floating, { top: insets.top + 12 }]}>
          <RoundButton label={t('common.back')} onPress={() => router.back()}>
            <ArrowLeft size={19} color={colors.ink} strokeWidth={2.25} />
          </RoundButton>
          <View style={{ flex: 1 }} />
          {preview ? null : (
            <>
              <RoundButton label={t('recipe.favorite')} onPress={toggleFavorite} selected={recipe.favorite}>
                {heart}
              </RoundButton>
              <RoundButton label={t('recipe.more')} onPress={() => setSheet('more')}>
                <Ellipsis size={19} color={colors.ink} strokeWidth={2.25} />
              </RoundButton>
            </>
          )}
        </View>
      )}

      {preview ? (
        <AddPackBar pack={recipe.fromPack!.id} />
      ) : (
        <View style={styles.actions}>
          <Button label={t('recipe.toMenu')} tone="secondary" icon={CalendarPlus} onPress={() => setSheet('menu')} />
          {canCook ? (
            <Button
              label={t('recipe.cookFor', { count: servings })}
              icon={ChefHat}
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/cook/[id]', params: { id, servings: String(servings), from: 'recipe' } })}
            />
          ) : null}
        </View>
      )}

      <MoreSheet
        recipe={recipe}
        open={sheet === 'more'}
        onClose={() => setSheet(null)}
        onOriginal={() => setSheet('original')}
        onHide={() => setSheet('hide')}
        onReport={() => setSheet('report')}
      />
      {recipe.fromPack ? (
        <>
          <HideSheet recipe={recipe} open={sheet === 'hide'} onClose={() => setSheet(null)} />
          <ReportSheet recipe={recipe} open={sheet === 'report'} onClose={() => setSheet(null)} />
        </>
      ) : null}
      <OriginalTextSheet recipe={recipe} open={sheet === 'original'} onClose={() => setSheet(null)} />
      <AddToMenuSheet recipe={recipe} open={sheet === 'menu'} onClose={() => setSheet(null)} />
      <SubstitutesSheet recipe={recipe} ingredient={substitutes} factor={factor} onClose={() => setSubstitutes(null)} />
    </View>
  );
}

/** A pack comes whole: from one of its recipes, the household adds all of it. */
function AddPackBar({ pack }: { pack: string }) {
  const { t } = useTranslation();
  const data = usePack(pack).data;
  const add = useAddPacks();
  return (
    <View style={[styles.actions, { flexDirection: 'column', alignItems: 'stretch', gap: 6 }]}>
      <Button
        label={data ? t('packs.recipe.addPackCount', { recipes: t('packs.recipeCount', { count: data.recipeCount }) }) : t('packs.recipe.addPack')}
        icon={Plus}
        busy={add.isPending}
        onPress={() => add.mutate([pack])}
      />
      {add.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
    </View>
  );
}

/** "v3 · Receta · por revisar": extracted automatically; check it against the original first. */
function Review({ recipe }: { recipe: RecipeData }) {
  const { t } = useTranslation();
  const update = useUpdateRecipe(recipe.id!);
  return (
    <View style={styles.review}>
      <View style={[styles.row, { alignItems: 'flex-start', gap: 10 }]}>
        <ListChecks size={17} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
        <Text style={[text.small, { flex: 1, fontSize: 14, lineHeight: 20 }]}>{t('recipe.review.check')}</Text>
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        <Pressable
          onPress={() => update.mutate({ needsReview: false })}
          disabled={update.isPending}
          accessibilityRole="button"
          style={[styles.reviewButton, { backgroundColor: colors.ink }]}>
          <Check size={16} color={colors.onAction} strokeWidth={2.75} />
          <Text style={[text.label, { color: colors.onAction, fontSize: 14 }]}>{t('recipe.review.looksGood')}</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push({ pathname: '/edit/[id]', params: { id: recipe.id! } })}
          accessibilityRole="button"
          style={[styles.reviewButton, { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.ink }]}>
          <Pencil size={15} color={colors.ink} strokeWidth={2.25} />
          <Text style={[text.label, { fontSize: 14 }]}>{t('recipe.review.fix')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RoundButton({ label, onPress, children, selected }: { label: string; onPress: () => void; children: React.ReactNode; selected?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected === undefined ? undefined : { selected }} style={styles.round}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center' },
  body: {
    gap: 18,
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 24,
    backgroundColor: colors.bg,
    borderTopWidth: 2,
    borderLeftWidth: 0,
    borderColor: colors.ink,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  source: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted, flexShrink: 1 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.sunk },
  chipText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.ink },
  fromPack: { alignSelf: 'flex-start', gap: 6, paddingLeft: 8, marginBottom: -6 },
  floating: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 10 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: colors.bg,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.line,
  },
  barTitle: { flex: 1, fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1.5,
    borderTopColor: colors.line,
  },
  review: { gap: 12, padding: 14, borderRadius: 18, backgroundColor: '#FCE7B8', borderWidth: 1.5, borderColor: colors.yolk },
  reviewButton: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 12 },
});
