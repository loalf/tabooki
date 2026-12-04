import { router } from 'expo-router';

import { useRecipeHref } from '@/components/recipe/open';
import { ArrowLeftRight, FileText, Flame, Heart, Info, Languages, Leaf, Minus, NotebookPen, Plus, ShieldAlert, Sparkles, Timer, Weight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useMe } from '@/api/me';
import { type Ingredient, type Recipe, useSimilarRecipes } from '@/api/library';
import { Chilli } from '@/components/library/bits';
import { Thumbnail } from '@/components/Thumbnail';
import { findTimers, formatDuration, scaleLine } from '@/lib/cook';
import { type FoodGroup, sortGroups } from '@/lib/facts';
import { formatNames, formatNumber } from '@/lib/format';
import { groupIngredients } from '@/lib/recipeText';
import { conflictText, notesReason } from '@/lib/taste';
import { colors, fonts, text } from '@/theme';

type Allergen = NonNullable<Recipe['allergens']>[number];

/** Food groups the allergens already name: "Lleva huevo" next to "Alérgenos huevo" says it twice. */
const NAMED_BY_ALLERGENS: Partial<Record<FoodGroup, Allergen[]>> = {
  fish: ['fish'],
  shellfish: ['crustaceans', 'molluscs'],
  egg: ['eggs'],
  dairy: ['milk'],
  gluten: ['gluten'],
  tree_nuts: ['tree_nuts'],
  peanuts: ['peanuts'],
  soy: ['soy'],
  sesame: ['sesame'],
};
const notNamedBy = (allergens: readonly Allergen[]) => (group: FoodGroup) => !NAMED_BY_ALLERGENS[group]?.some((a) => allergens.includes(a));

/** "45 min · 🔥 620 kcal · contundente · 🌶🌶": what it takes, at a glance ("Facts" in the .pen). */
export function Facts({ recipe }: { recipe: Recipe }) {
  const { t, i18n } = useTranslation();
  const items: React.ReactNode[] = [];
  if (recipe.totalMinutes != null)
    items.push(
      <Fact key="time" icon={<Timer size={15} color={colors.ink} strokeWidth={2.25} />} bold>
        {t('today.minutes', { count: recipe.totalMinutes })}
      </Fact>,
    );
  if (recipe.nutrition)
    items.push(
      <Fact key="kcal" icon={<Flame size={15} color={colors.paprika} strokeWidth={2.25} />} bold>
        {formatNumber(recipe.nutrition.kcal, i18n.language)} kcal
      </Fact>,
    );
  // "Normal" says nothing: only light or hearty is worth a word.
  if (recipe.heaviness && recipe.heaviness !== 'medium')
    items.push(
      <Fact key="heavy" icon={<Weight size={15} color={colors.ink} strokeWidth={2.25} />}>
        {t(`recipe.facts.heaviness.${recipe.heaviness}`).toLowerCase()}
      </Fact>,
    );
  if (recipe.diet)
    items.push(
      <Fact key="diet" icon={<Leaf size={15} color={colors.ink} strokeWidth={2.25} />}>
        {t(`recipe.facts.diet.${recipe.diet}`).toLowerCase()}
      </Fact>,
    );
  if (recipe.spice != null && recipe.spice > 0)
    items.push(
      <View key="spice" style={styles.row} accessibilityLabel={t(`recipe.facts.spice.${recipe.spice}`)}>
        <Chilli on />
        <Chilli on={recipe.spice >= 2} />
      </View>,
    );
  if (!items.length) return null;
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: 7 }]}>
      {items.flatMap((item, i) => (i ? [<Text key={`dot${i}`} style={styles.dot}>·</Text>, item] : [item]))}
    </View>
  );
}

function Fact({ icon, children, bold = false }: { icon: React.ReactNode; children: React.ReactNode; bold?: boolean }) {
  return (
    <View style={[styles.row, { gap: 6 }]}>
      {icon}
      <Text style={[styles.fact, bold && { fontFamily: fonts.uiBold }]}>{children}</Text>
    </View>
  );
}

/**
 * "Lleva cerdo · embutido · Alérgenos gluten · sulfitos", and how it sits with the household's
 * tastes: what goes against them, or what the notes say.
 */
export function Contains({ recipe }: { recipe: Recipe }) {
  const { t, i18n } = useTranslation();
  const allergens = recipe.allergens ?? [];
  const optionalAllergens = recipe.optionalAllergens ?? [];
  const groups = sortGroups(recipe.foodGroups ?? []).filter(notNamedBy(allergens));
  const optionalGroups = sortGroups(recipe.optionalFoodGroups ?? []).filter(notNamedBy([...allergens, ...optionalAllergens]));
  const conflicts = recipe.tasteConflicts ?? [];
  const notes = notesReason(recipe.notesFit, i18n.language);
  if (!groups.length && !optionalGroups.length && !allergens.length && !optionalAllergens.length && !conflicts.length && !notes) return null;

  return (
    <View style={{ gap: 8 }}>
      {groups.length || optionalGroups.length || allergens.length || optionalAllergens.length ? (
        <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
          {groups.length || optionalGroups.length ? <Text style={styles.label}>{t('recipe.facts.contains')}</Text> : null}
          {groups.map((g) => (
            <Tag key={g} text={t(`recipe.facts.group.${g}`)} />
          ))}
          {optionalGroups.map((g) => (
            <Tag key={g} text={t(`recipe.facts.group.${g}`)} optional />
          ))}
          {allergens.length || optionalAllergens.length ? (
            <Text style={styles.label}>
              {groups.length || optionalGroups.length ? '· ' : ''}
              {t('recipe.allergens')}
            </Text>
          ) : null}
          {allergens.map((a) => (
            <Tag key={a} text={t(`recipe.allergen.${a}`)} allergen />
          ))}
          {optionalAllergens.map((a) => (
            <Tag key={a} text={t(`recipe.allergen.${a}`)} allergen optional />
          ))}
        </View>
      ) : null}
      {conflicts.length ? (
        <View style={[styles.row, { alignItems: 'flex-start', gap: 6 }]}>
          <ShieldAlert size={14} color={colors.action} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1, color: colors.action, fontFamily: fonts.uiBold }]}>
            {t('taste.misfit')}: {conflicts.map((c) => conflictText(c, t, i18n.language)).join(' · ')}
          </Text>
        </View>
      ) : null}
      {notes && recipe.notesFit ? (
        <View style={[styles.row, { alignItems: 'flex-start', gap: 6 }]}>
          {recipe.notesFit.fit === 'good' ? (
            <Sparkles size={14} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
          ) : (
            <NotebookPen size={14} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 2 }} />
          )}
          <Text style={[text.small, { flex: 1 }, recipe.notesFit.fit === 'poor' && { color: colors.muted }]}>
            {t(recipe.notesFit.fit === 'good' ? 'recipe.fitsTaste' : 'recipe.misfitsTaste', { why: notes })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Tag({ text: label, allergen = false, optional = false }: { text: string; allergen?: boolean; optional?: boolean }) {
  return (
    <View style={[styles.tag, allergen && styles.allergen, optional && { opacity: 0.6, borderStyle: 'dashed' }]}>
      <Text style={[styles.tagText, allergen && { color: colors.action }]}>{label}</Text>
    </View>
  );
}

/** The leading amount of an ingredient line, to set it apart ("300 g" | "lentejas pardinas"). As in the web app. */
const AMOUNT =
  /^((?:\d*[½¼¾⅓⅔]|\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)(?:\s*(?:-|–|a)\s*\d+(?:[.,]\d+)?)?\s*(?:(?:kg|g|gr|mg|l|ml|cl|dl|oz|lb|cdas?|cditas?|cdtas?|cucharadas?|cucharaditas?|tazas?|vasos?|dientes?|hojas?|latas?|pizcas?|ramitas?|manojos?|tbsp|tsp|cups?|cloves?|cans?|pinch(?:es)?)\b\.?)?)\s*(.*)$/i;

export function splitAmount(line: string): { amount: string; name: string } {
  const match = AMOUNT.exec(line);
  if (!match || !match[2]) return { amount: '', name: line };
  return { amount: match[1].trim(), name: match[2].replace(/^(de|del|of)\s+/i, '') };
}

/**
 * "Ingredientes" with the servings stepper: lines scale with it (those it can't scale say by how
 * much); ⇆ on a line opens what can stand in for it.
 */
export function Ingredients({
  recipe,
  servings,
  onServings,
  onSubstitutes,
}: {
  recipe: Recipe;
  servings: number;
  onServings: (n: number) => void;
  onSubstitutes: (ingredient: Ingredient) => void;
}) {
  const { t, i18n } = useTranslation();
  const ingredients = recipe.ingredients ?? [];
  const factor = servings / (recipe.servings || servings);
  return (
    <View>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t('recipe.ingredients')}
        </Text>
        <View style={styles.stepper} accessibilityLabel={t('recipe.servings')}>
          <Pressable onPress={() => onServings(servings - 1)} disabled={servings <= 1} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('recipe.form.fewer')}>
            <Minus size={15} color={servings <= 1 ? colors.line : colors.ink} strokeWidth={2.5} />
          </Pressable>
          <Text style={[text.label, { minWidth: 70, textAlign: 'center' }]} accessibilityLiveRegion="polite">
            {t('today.servings', { count: servings })}
          </Text>
          <Pressable onPress={() => onServings(servings + 1)} disabled={servings >= 50} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('recipe.form.more')}>
            <Plus size={15} color={colors.ink} strokeWidth={2.5} />
          </Pressable>
        </View>
      </View>
      {ingredients.length === 0 ? (
        <Text style={[text.lead, { paddingTop: 10 }]}>{t('recipe.noIngredients')}</Text>
      ) : (
        groupIngredients(ingredients).map((group, g) => (
          <View key={g} style={{ paddingTop: g ? 12 : 4 }}>
            {group.name ? <Text style={[styles.label, { fontFamily: fonts.uiBold, paddingTop: 6 }]}>{group.name}</Text> : null}
            {group.items.map((ingredient, i) => {
              const line = scaleLine(ingredient.rawText, ingredient.quantity, factor, i18n.language);
              const { amount, name } = splitAmount(line.text);
              const subs = (ingredient.canonicalKey && recipe.substitutes?.[ingredient.canonicalKey]) || [];
              const last = i === group.items.length - 1 && g === groupIngredients(ingredients).length - 1;
              return (
                <View key={i} style={[styles.ingredient, !last && styles.divider, ingredient.optional && { opacity: 0.6 }]}>
                  <Text style={styles.amount}>{amount}</Text>
                  <Text style={styles.name}>{name}</Text>
                  {!line.scaled && factor !== 1 ? (
                    <View style={styles.notScaled} accessibilityLabel={t('cook.notScaled')}>
                      <Text style={styles.tagText}>×{new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(factor)}</Text>
                    </View>
                  ) : null}
                  {subs.length ? (
                    <Pressable
                      onPress={() => onSubstitutes(ingredient)}
                      style={styles.sub}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={t('recipe.substitutes.show', { name: ingredient.name ?? ingredient.rawText })}>
                      <ArrowLeftRight size={13} color={colors.ink} strokeWidth={2.25} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))
      )}
    </View>
  );
}

/** "Pasos", numbered, each with the timers it mentions; then the cook's notes. */
export function Steps({ recipe }: { recipe: Recipe }) {
  const { t } = useTranslation();
  const steps = recipe.steps ?? [];
  return (
    <View style={{ gap: 16 }}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t('recipe.steps')}
        </Text>
        {steps.length ? <Text style={styles.label}>{t('recipe.stepCount', { count: steps.length })}</Text> : null}
      </View>
      {steps.length === 0 ? <Text style={text.lead}>{t('recipe.noSteps')}</Text> : null}
      {steps.map((step, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.step}>{step}</Text>
            {findTimers(step).length ? (
              <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
                {findTimers(step).map((timer) => (
                  <View key={timer.seconds} style={[styles.tag, styles.row, { gap: 5 }]}>
                    <Timer size={12} color={colors.ink} strokeWidth={2.25} />
                    <Text style={styles.tagText}>{formatDuration(timer.seconds)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      ))}
      {recipe.notes ? (
        <View style={[styles.card, { gap: 6 }]}>
          <Text style={styles.eyebrow}>{t('recipe.notes')}</Text>
          <Text style={text.body}>{recipe.notes}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * "Nutrition" in the .pen: what one serving brings, added up from the lines' weights and their
 * foods. An estimate, and it says how complete.
 */
export function NutritionCard({ nutrition }: { nutrition: NonNullable<Recipe['nutrition']> }) {
  const { t, i18n } = useTranslation();
  const grams = (value: number) => `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value)} g`;
  // Share of the energy: protein and carbs 4 kcal/g, fat 9.
  const energy = { protein: nutrition.protein * 4, carbs: nutrition.carbs * 4, fat: nutrition.fat * 9 };
  const sum = energy.protein + energy.carbs + energy.fat || 1;
  const macros = [
    { key: 'protein', label: t('recipe.nutrition.protein'), value: nutrition.protein, share: energy.protein / sum, color: colors.ink },
    { key: 'carbs', label: t('recipe.nutrition.carbs'), value: nutrition.carbs, share: energy.carbs / sum, color: colors.action, sub: t('recipe.nutrition.sugarOf', { grams: grams(nutrition.sugar) }) },
    { key: 'fat', label: t('recipe.nutrition.fat'), value: nutrition.fat, share: energy.fat / sum, color: colors.yolk, sub: t('recipe.nutrition.saturatedOf', { grams: grams(nutrition.saturatedFat) }) },
  ];
  const percent = (share: number) => `${Math.round(share * 100)} %`;

  return (
    <View style={[styles.card, { gap: 14 }]}>
      <View>
        <Text style={styles.eyebrow}>{t('recipe.nutrition.perServing')}</Text>
        <View style={[styles.row, { alignItems: 'flex-end', gap: 6 }]}>
          <Text style={styles.kcal}>{formatNumber(nutrition.kcal, i18n.language)}</Text>
          <Text style={[styles.label, { fontFamily: fonts.uiBold, fontSize: 15, paddingBottom: 3 }]}>kcal</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {macros.map((m) => (
          <View key={m.key} style={{ flex: Math.max(m.share, 0.04), height: 12, borderRadius: 6, backgroundColor: m.color }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {macros.map((m) => (
          <View key={m.key} style={{ flex: 1, gap: 1 }}>
            <Text style={styles.label}>{m.label}</Text>
            <Text style={styles.macro}>{grams(m.value)}</Text>
            <Text style={styles.small}>{percent(m.share)}</Text>
            {m.sub ? <Text style={styles.small}>{m.sub}</Text> : null}
          </View>
        ))}
      </View>
      <View style={styles.cardFooter}>
        <View style={[styles.row, { gap: 8 }]}>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{t('recipe.nutrition.fiberIs', { grams: grams(nutrition.fiber) })}</Text>
          </View>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{t('recipe.nutrition.saltIs', { grams: grams(nutrition.salt) })}</Text>
          </View>
        </View>
        <View style={[styles.row, { alignItems: 'flex-start', gap: 6 }]}>
          <Info size={13} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 1 }} />
          <Text style={[styles.small, { flex: 1, lineHeight: 15 }]}>
            {t('recipe.nutrition.estimateOf', { percent: Math.round(nutrition.coverage * 100) })}
            {nutrition.unweighed > 0 ? ` ${t('recipe.nutrition.unweighed', { count: nutrition.unweighed })}` : ''}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** "Más como esta": the library's recipes sharing the most with this one, and what they share. */
export function Similar({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const recipeHref = useRecipeHref();
  const similar = useSimilarRecipes(id);
  if (!similar.data?.length) return null;
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {t('recipe.similar.title')}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
        {similar.data.map((recipe) => (
          <Pressable key={recipe.id} style={{ width: 140, gap: 6 }} onPress={() => router.push(recipeHref(recipe.id!))} accessibilityRole="link">
            <View>
              <Thumbnail src={recipe.thumbnail} style={styles.similarPhoto} />
              {recipe.favorite ? (
                <View style={styles.similarHeart}>
                  <Heart size={13} color={colors.action} fill={colors.action} strokeWidth={2.25} />
                </View>
              ) : null}
            </View>
            <Text style={[text.label, { lineHeight: 16 }]} numberOfLines={2}>
              {recipe.title}
            </Text>
            {recipe.shared?.length ? (
              <Text style={styles.small} numberOfLines={1}>
                {t('recipe.similar.with', { what: formatNames(recipe.shared.slice(0, 2).map((name) => name[lang]), i18n.language) })}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** Where the recipe came from: its original text, the model that read it, the language it was in. */
/** No onReport: a recipe the household only reads (its pack isn't added), with nothing to report. */
export function Origin({ recipe, onOriginal, onReextract, onReport }: { recipe: Recipe; onOriginal: () => void; onReextract: () => void; onReport?: () => void }) {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const models = me?.extractionModels ?? [];
  const outdated = Boolean(recipe.extractedBy && models.length && !models.includes(recipe.extractedBy));
  const lines: { icon: typeof FileText; text: string; onPress?: () => void }[] = [];
  if (recipe.source?.originalText) lines.push({ icon: FileText, text: t('recipe.originalText'), onPress: onOriginal });
  if (recipe.extractedBy) lines.push({ icon: Sparkles, text: `${t('recipe.extractedBy', { model: recipe.extractedBy })}${outdated ? ` · ${t('recipe.reextract.newer')}` : ''}` });
  if (recipe.translatedFrom) lines.push({ icon: Languages, text: t(`recipe.translatedFrom.${recipe.translatedFrom}`) });
  if (!lines.length && !recipe.source) return null;
  return (
    <View style={styles.origin}>
      {lines.map((line) => (
        <Pressable key={line.text} disabled={!line.onPress} onPress={line.onPress} style={[styles.row, { gap: 8 }]} accessibilityRole={line.onPress ? 'button' : undefined}>
          <line.icon size={14} color={colors.muted} strokeWidth={2.25} />
          <Text style={[styles.label, { flex: 1 }, line.onPress && { textDecorationLine: 'underline' }]}>{line.text}</Text>
        </Pressable>
      ))}
      {/* A pack's recipe is fixed by Tabooki: the household reports what is wrong instead. */}
      {recipe.fromPack ? (
        onReport ? (
          <Pressable onPress={onReport} accessibilityRole="button" hitSlop={6}>
            <Text style={text.label}>{t('packs.recipe.report')}</Text>
          </Pressable>
        ) : null
      ) : recipe.source ? (
        <Pressable onPress={onReextract} accessibilityRole="button" hitSlop={6}>
          <Text style={text.label}>{t('recipe.reextract.action')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { fontFamily: fonts.uiMedium, fontSize: 14, color: colors.muted },
  fact: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.ink },
  label: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  small: { fontFamily: fonts.uiMedium, fontSize: 11, lineHeight: 16, color: colors.muted },
  tag: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.sunk },
  allergen: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.action, paddingVertical: 2 },
  tagText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.ink },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10 },
  sectionTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 29, color: colors.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 18 },
  ingredient: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  amount: { width: 72, fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  name: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 22, color: colors.ink },
  notScaled: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8, backgroundColor: colors.sunk },
  sub: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.onAction },
  step: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 23, color: colors.ink },
  card: { padding: 16, paddingBottom: 14, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  kcal: { fontFamily: fonts.uiBold, fontSize: 28, lineHeight: 31, color: colors.ink },
  macro: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 23, color: colors.ink },
  cardFooter: { gap: 10, paddingTop: 12, borderTopWidth: 1.5, borderTopColor: colors.line },
  similarPhoto: { width: 140, height: 96, borderRadius: 16, borderWidth: 2, borderColor: colors.ink },
  similarHeart: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  origin: { gap: 8, paddingTop: 14, borderTopWidth: 1.5, borderTopColor: colors.line },
});
