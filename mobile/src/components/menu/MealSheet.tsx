import { router } from 'expo-router';
import { BookOpen, Check, ChefHat, DoorOpen, Flame, Lock, LockOpen, Minus, Plus, RefreshCw, Search, ShieldAlert, Shuffle, Sparkles, Star, TriangleAlert, UtensilsCrossed, Wand2, X } from 'lucide-react-native';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { type RecipeSummary, useRecipe, useRecipes } from '@/api/library';
import { type MealPlan, type MealPlanEntry, type PlannedRecipe, useRemoveMeal, useRestoreMeal, useSwapMeal, useSwapSide, useUpdateMeal } from '@/api/plan';
import { type SwapReason, useSwapFeedback } from '@/api/taste';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Segmented } from '@/components/Segmented';
import { useRecipeHref } from '@/components/recipe/open';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { sortGroups } from '@/lib/facts';
import { formatNumber, formatWeekday } from '@/lib/format';
import { firstWord, mealKcal, mealMinutes, sideRole } from '@/lib/meal';
import { mealReasons } from '@/lib/reasons';
import { type Reason, suggestFor } from '@/lib/suggest';
import { conflictText, misfit } from '@/lib/taste';
import { getPref, setPref } from '@/lib/prefs';
import { toast } from '@/lib/toast';
import { useDebounced } from '@/lib/useDebounced';
import { parseIsoDate } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

import { cookHref } from '@/components/today/Meals';

import { dayTitle } from './Week';

const ASK_KEY = 'tabooki.askWhySwap';

/**
 * "Fuera": takes the meal off the menu (eaten out). One tap, so it can be taken back for a few
 * seconds; removing it unlinks the meals that were its leftovers, and the undo links them again.
 */
export function useTakeOffMenu() {
  const { t } = useTranslation();
  const remove = useRemoveMeal();
  const restore = useRestoreMeal();
  const takeOff = (plan: MealPlan, entry: MealPlanEntry, onDone?: () => void) => {
    const leftovers = (plan.entries ?? []).filter((e) => e.leftoverOfId === entry.id).map((e) => e.id!);
    const back = () =>
      restore.mutateAsync({
        planId: plan.id!,
        entry: entry.id!,
        date: entry.date!,
        slot: entry.slot ?? 'dinner',
        servings: entry.servings!,
        recipe: entry.recipe?.id ?? null,
        side: entry.side?.id ?? null,
        sideRating: entry.sideRating ?? null,
        sideReasons: entry.sideReasons ?? [],
        locked: entry.locked ?? false,
        rating: entry.rating ?? null,
        cooked: entry.cooked ?? null,
        reasons: entry.reasons ?? [],
        leftoverOf: entry.leftoverOfId ?? null,
        leftovers,
      });
    remove.mutate(
      { planId: plan.id!, entry: entry.id! },
      {
        onSuccess: () => {
          onDone?.();
          toast({
            icon: UtensilsCrossed,
            title: t('plan.removed', { meal: t(`meal.${entry.slot}`) }),
            action: { label: t('common.undo'), run: () => void back().catch(() => toast({ tone: 'error', title: t('plan.restoreError') })) },
          });
        },
      },
    );
  };
  return { takeOff, isPending: remove.isPending, isError: remove.isError };
}

type Step = 'meal' | { pick: PickFor } | { why: { id: string; title: string } };
/** Which dish of the meal "Elegir de mis recetas" chooses. */
type PickFor = 'main' | 'side';

/**
 * "v3 · Comida (sheet)": everything about one planned meal. Cook it, open it, keep it when the
 * week is planned again, take it off (eaten out), servings; swap it for one of three suggestions
 * (each says why), one of your recipes, or let Tabooki pick. After a swap it asks why, now and
 * then: that teaches the household's likings. A main comes with its second dish ("v3 · Comida ·
 * dos platos"): each has its own shuffle, the side can be taken off or put back, and "Elegir de mis
 * recetas" chooses either dish.
 */
export function MealSheet({ plan, entry, onClose }: { plan: MealPlan | null; entry: MealPlanEntry | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('meal');
  const close = () => {
    setStep('meal');
    onClose();
  };
  const open = plan !== null && entry !== null;
  return (
    <Sheet open={open} onClose={close} label={t('common.close')}>
      {open ? (
        step === 'meal' ? (
          <Meal plan={plan} entry={entry} onClose={close} onStep={setStep} />
        ) : 'pick' in step ? (
          <Picker plan={plan} entry={entry} dish={step.pick} onBack={() => setStep('meal')} onSwapped={(was) => (was ? setStep({ why: was }) : close())} />
        ) : (
          <SwapWhy recipe={step.why} entry={entry} onDone={close} />
        )
      ) : null}
    </Sheet>
  );
}

/** Whether to ask why after a swap (someone can say "don't ask again" on this phone). */
async function shouldAskWhy(): Promise<boolean> {
  return (await getPref(ASK_KEY)) !== 'off';
}

function Meal({ plan, entry, onClose, onStep }: { plan: MealPlan; entry: MealPlanEntry; onClose: () => void; onStep: (step: Step) => void }) {
  const { t, i18n } = useTranslation();
  const recipeHref = useRecipeHref();
  const update = useUpdateMeal();
  const swap = useSwapMeal();
  const swapSide = useSwapSide();
  const { takeOff, isPending: removing, isError: removeFailed } = useTakeOffMenu();
  const recipe = entry.recipe;
  const side = entry.side;
  const ids = { planId: plan.id!, entry: entry.id! };
  const busy = update.isPending || removing || swap.isPending || swapSide.isPending;
  const leftoverOf = entry.leftoverOfId ? plan.entries?.find((e) => e.id === entry.leftoverOfId) : undefined;
  const { good, warnings } = mealReasons(entry, t, i18n.language);
  const kcal = mealKcal(entry);
  const minutes = mealMinutes(entry);
  const role = sideRole(entry);
  // A main whose side was taken off can get one back.
  const wantsSide = !side && recipe?.course === 'main' && !leftoverOf;
  const was = recipe?.id && !leftoverOf ? { id: recipe.id, title: recipe.title } : null;
  const swapped = async () => (was && (await shouldAskWhy()) ? onStep({ why: was }) : onClose());
  const choose = (id: string) => update.mutate({ ...ids, recipe: id }, { onSuccess: () => (id === recipe?.id ? onClose() : void swapped()) });

  return (
    <View style={[{ gap: 16 }, busy && { opacity: 0.7 }]}>
      <View style={{ gap: 2 }}>
        <Text style={styles.eyebrow}>
          {side
            ? `${dayTitle(entry.date!, i18n.language)} · ${t(`meal.${entry.slot}`)} · ${t('today.servings', { count: entry.servings })}`
            : `${dayTitle(entry.date!, i18n.language)} · ${t('today.servings', { count: entry.servings })}`}
        </Text>
        {/* The meal, or "Dos platos": the dishes themselves are in the card below. */}
        <Text style={styles.title}>{side ? t('menu.sheet.twoDishes') : t(`meal.${entry.slot}`)}</Text>
        {leftoverOf ? <Text style={[text.label, { color: colors.action }]}>{t('today.leftoversOf', { day: formatWeekday(leftoverOf.date!, i18n.language) })}</Text> : null}
      </View>

      {recipe ? (
        <View style={styles.dishes}>
          <Dish
            dish={recipe}
            role={side ? t('menu.sheet.main') : null}
            busy={swap.isPending}
            onShuffle={leftoverOf ? undefined : () => swap.mutate(ids, { onSuccess: () => void swapped() })}
            disabled={busy}
          />
          {side ? (
            <>
              <View style={styles.dishDivider} />
              <Dish dish={side} role={t(`menu.sheet.${role}`)} busy={swapSide.isPending} onShuffle={leftoverOf ? undefined : () => swapSide.mutate(ids)} disabled={busy} />
            </>
          ) : null}
        </View>
      ) : null}
      {wantsSide ? (
        <Pressable style={styles.addSide} onPress={() => onStep({ pick: 'side' })} disabled={busy} accessibilityRole="button">
          <Plus size={16} color={colors.action} strokeWidth={2.5} />
          <Text style={[text.label, { color: colors.action }]}>{t('menu.sheet.addSide')}</Text>
        </Pressable>
      ) : null}

      {kcal != null || (side && minutes != null) ? (
        <View style={styles.line}>
          <Flame size={16} color={colors.paprika} strokeWidth={2.25} />
          <Text style={text.label}>
            {side
              ? t('menu.sheet.together', {
                  what: [minutes != null ? t('today.minutes', { count: minutes }) : null, kcal != null ? t('menu.sheet.perPerson', { kcal: formatNumber(kcal, i18n.language) }) : null]
                    .filter(Boolean)
                    .join(' · '),
                })
              : t('menu.sheet.perPerson', { kcal: formatNumber(kcal!, i18n.language) })}
          </Text>
        </View>
      ) : null}
      {good.length ? (
        <View style={[styles.line, { alignItems: 'flex-start' }]}>
          <Sparkles size={15} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1, color: colors.muted }]}>{capitalize(good.join(' · '))}</Text>
        </View>
      ) : null}
      {warnings.map((warning) => (
        <View key={warning} style={styles.warning}>
          <TriangleAlert size={15} color={colors.action} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1, fontFamily: fonts.uiBold }]}>{warning}</Text>
        </View>
      ))}

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button
          label={t('cook.open')}
          icon={ChefHat}
          style={{ flex: 1 }}
          disabled={!recipe || Boolean(leftoverOf)}
          onPress={() => {
            onClose();
            router.push(cookHref(plan, entry, 'menu'));
          }}
        />
        <Button
          label={t('menu.sheet.recipe')}
          icon={BookOpen}
          tone="secondary"
          disabled={!recipe}
          onPress={() => {
            onClose();
            router.push(recipeHref(recipe!.id!));
          }}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tile
          icon={entry.locked ? Lock : LockOpen}
          label={entry.locked ? t('plan.sheet.locked') : t('menu.sheet.keep')}
          on={entry.locked}
          disabled={busy}
          onPress={() => update.mutate({ ...ids, locked: !entry.locked })}
        />
        {side && !leftoverOf ? (
          <Tile icon={X} label={withoutSide(side, role, t, i18n.language)} disabled={busy} onPress={() => update.mutate({ ...ids, side: null })} />
        ) : null}
        <Tile icon={DoorOpen} label={t('plan.sheet.out')} disabled={busy} onPress={() => takeOff(plan, entry, onClose)} />
      </View>
      {entry.locked ? <Text style={[text.small, { color: colors.muted, marginTop: -8 }]}>{t('plan.sheet.lockedHint')}</Text> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[text.label, { fontSize: 15 }]}>{t('recipe.servings')}</Text>
        <View style={styles.stepper}>
          <Pressable
            onPress={() => update.mutate({ ...ids, servings: (entry.servings ?? 1) - 1 })}
            disabled={busy || (entry.servings ?? 1) <= 1}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('plan.fewer')}>
            <Minus size={15} color={colors.ink} strokeWidth={2.5} />
          </Pressable>
          <Text style={[text.label, { minWidth: 76, textAlign: 'center' }]}>{t('today.servings', { count: entry.servings })}</Text>
          <Pressable
            onPress={() => update.mutate({ ...ids, servings: (entry.servings ?? 1) + 1 })}
            disabled={busy || (entry.servings ?? 1) >= 50}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('plan.more')}>
            <Plus size={15} color={colors.ink} strokeWidth={2.5} />
          </Pressable>
        </View>
      </View>

      {!leftoverOf ? <Suggestions plan={plan} entry={entry} disabled={busy} onChoose={choose} /> : null}
      <View style={{ gap: 4 }}>
        <Pressable style={styles.pick} onPress={() => onStep({ pick: 'main' })} disabled={busy} accessibilityRole="button">
          <Search size={18} color={colors.muted} strokeWidth={2.25} />
          <Text style={[text.body, { color: colors.muted, flex: 1 }]}>{t('plan.sheet.pick')}</Text>
        </Pressable>
        <Pressable style={styles.surprise} onPress={() => swap.mutate(ids, { onSuccess: () => void swapped() })} disabled={busy} accessibilityRole="button">
          <Wand2 size={16} color={colors.action} strokeWidth={2.25} />
          <Text style={[text.label, { color: colors.action }]}>{t('plan.sheet.surprise')}</Text>
        </Pressable>
      </View>
      {update.isError || removeFailed || swap.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
    </View>
  );
}

/** One dish of the meal: its photo, what it is in a two-dish meal ("PRINCIPAL"), title, time and kcal, and a shuffle. */
function Dish({ dish, role, busy, disabled, onShuffle }: { dish: PlannedRecipe; role: string | null; busy: boolean; disabled: boolean; onShuffle?: () => void }) {
  const { t } = useTranslation();
  const kcal = dish.nutrition?.kcal;
  return (
    <View style={styles.dish}>
      <Thumbnail src={dish.source?.thumbnail} style={styles.dishThumb} />
      <View style={{ flex: 1, gap: 1 }}>
        {role ? <Text style={styles.role}>{role}</Text> : null}
        <Text style={[text.label, { fontSize: 16, lineHeight: 22 }]} numberOfLines={2}>
          {dish.title}
        </Text>
        <Text style={styles.meta}>
          {[dish.totalMinutes != null ? t('today.minutes', { count: dish.totalMinutes }) : null, kcal != null ? `${kcal} kcal` : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {onShuffle ? (
        <Pressable onPress={onShuffle} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${t('plan.sheet.surprise')}: ${dish.title}`} style={styles.round}>
          {busy ? <ActivityIndicator size="small" color={colors.ink} /> : <Shuffle size={18} color={colors.ink} strokeWidth={2.25} />}
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Sin ensalada": the side's first word in Spanish, as the design has it; "No side" in English. */
function withoutSide(side: PlannedRecipe, role: 'side' | 'starter', t: TFunction, language: string): string {
  if (language.startsWith('en')) return t(`menu.sheet.without.${role}`);
  return t('menu.sheet.without.dish', { dish: firstWord(side.title).toLocaleLowerCase('es') });
}

function Tile({ icon: Icon, label, on = false, disabled, onPress }: { icon: typeof Lock; label: string; on?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.tile, on && styles.tileOn]}>
      <Icon size={17} color={colors.ink} strokeWidth={2.25} />
      <Text style={[text.label, { fontSize: 14 }]}>{label}</Text>
    </Pressable>
  );
}

/** "Cambiar por…": three recipes that fit this meal, each saying why; "Otras" shows three more. */
function Suggestions({ plan, entry, disabled, onChoose }: { plan: MealPlan; entry: MealPlanEntry; disabled: boolean; onChoose: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const { data: library = [] } = useRecipes();
  const [round, setRound] = useState(0);
  const [seen, setSeen] = useState<string[]>([]);
  const current = entry.recipe?.id ? [entry.recipe.id] : [];
  let suggestions = suggestFor({ library, plan, entry, round, exclude: [...seen, ...current] });
  // Seen them all: start over rather than show nothing.
  if (!suggestions.length && seen.length) suggestions = suggestFor({ library, plan, entry, round, exclude: current });
  if (!suggestions.length) return null;

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={styles.section}>{t('plan.sheet.swapFor')}</Text>
        <Pressable
          onPress={() => {
            setSeen((s) => [...s, ...suggestions.map((x) => x.recipe.id!)]);
            setRound((r) => r + 1);
          }}
          hitSlop={8}
          style={styles.line}
          accessibilityRole="button">
          <RefreshCw size={15} color={colors.action} strokeWidth={2.25} />
          <Text style={[text.label, { color: colors.action }]}>{t('plan.sheet.others')}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
        {suggestions.map(({ recipe, reason }) => (
          <Pressable key={recipe.id} disabled={disabled} onPress={() => onChoose(recipe.id!)} style={styles.suggestion} accessibilityRole="button">
            <Thumbnail src={recipe.source?.thumbnail} style={styles.suggestionPhoto} />
            <View style={{ padding: 10, gap: 6, flex: 1 }}>
              <Text style={[text.label, { fontSize: 14 }]} numberOfLines={2}>
                {recipe.title}
              </Text>
              {recipe.tasteConflicts?.length ? (
                <Text style={styles.meta}>{conflictText(recipe.tasteConflicts[0], t, i18n.language)}</Text>
              ) : (
                <ReasonPill reason={reason} />
              )}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function ReasonPill({ reason }: { reason: Reason }) {
  const { t, i18n } = useTranslation();
  const label = (() => {
    switch (reason.kind) {
      case 'queued':
        return t('plan.reason.queued');
      case 'favorite':
        return t('plan.reason.favorite');
      case 'rated':
        return t('plan.reason.rated', { count: reason.stars });
      case 'never':
        return t('plan.reason.never');
      case 'notSince':
        return t('plan.reason.notSince', { month: new Intl.DateTimeFormat(i18n.language, { month: 'long' }).format(parseIsoDate(reason.date)) });
      case 'quick':
        return t('plan.reason.quick', { count: reason.minutes });
      case 'minutes':
        return reason.minutes ? t('today.minutes', { count: reason.minutes }) : t('plan.reason.idea');
    }
  })();
  const Icon = reason.kind === 'rated' ? Star : Sparkles;
  return (
    <View style={styles.reason}>
      <Icon size={12} color={colors.action} strokeWidth={2.25} />
      <Text style={[styles.meta, { fontSize: 11, lineHeight: 15, color: colors.ink, fontFamily: fonts.uiBold }]}>{label}</Text>
    </View>
  );
}

/**
 * "Elegir de mis recetas": the library, the ones for this meal and that fit first. For a main it
 * chooses either dish ("Principal · Acompañamiento"): sides and starters go to the end of the
 * mains and to the top of the sides, so a side isn't put in place of the main by mistake.
 */
function Picker({
  plan,
  entry,
  dish: initial,
  onBack,
  onSwapped,
}: {
  plan: MealPlan;
  entry: MealPlanEntry;
  dish: PickFor;
  onBack: () => void;
  onSwapped: (was: { id: string; title: string } | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const [q, setQ] = useState('');
  const query = useDebounced(q, 250);
  const { data: recipes = [], isPending } = useRecipes({ q: query, tags: [], favorite: false, needsReview: false });
  const update = useUpdateMeal();
  const swapSide = useSwapSide();
  // Something the household can't eat needs a second tap.
  const [confirming, setConfirming] = useState<string | null>(null);
  const twoDishes = entry.recipe?.course === 'main' && !entry.leftoverOfId;
  const [dish, setDish] = useState<PickFor>(twoDishes ? initial : 'main');
  const forSide = dish === 'side';
  const now = forSide ? entry.side?.id : entry.recipe?.id;
  const slot = entry.slot ?? 'dinner';
  const suits = (types?: string[]) => !types?.length || types.includes(slot);
  const isSide = (r: RecipeSummary) => r.course === 'side' || r.course === 'starter';
  const rank = (r: RecipeSummary) =>
    Number(r.id === now) * 16 + (twoDishes ? Number(isSide(r) === forSide) * 8 : 0) + Number(suits(r.mealTypes)) * 2 + Number(!r.tasteConflicts?.length);
  const sorted = [...recipes].sort((a, b) => rank(b) - rank(a));
  const was = entry.recipe?.id && !entry.leftoverOfId ? { id: entry.recipe.id, title: entry.recipe.title } : null;
  const ids = { planId: plan.id!, entry: entry.id! };
  const pick = (id: string) =>
    forSide
      ? update.mutate({ ...ids, side: id }, { onSuccess: onBack })
      : update.mutate(
          { ...ids, recipe: id },
          {
            onSuccess: async () => onSwapped(id !== was?.id && was && (await shouldAskWhy()) ? was : null),
          },
        );

  return (
    <View style={{ gap: 12 }}>
      <Pressable onPress={onBack} hitSlop={8} accessibilityRole="button">
        <Text style={[text.label, { color: colors.muted }]}>← {t('common.back')}</Text>
      </Pressable>
      <Text style={styles.title}>{twoDishes ? t('plan.sheet.pick') : t('plan.picker.title', { meal: t(`meal.${slot}`).toLowerCase() })}</Text>
      {twoDishes ? (
        <Segmented<PickFor>
          label={t('plan.picker.dish')}
          value={dish}
          onChange={(d) => {
            if (d) setDish(d);
            setConfirming(null);
          }}
          options={[
            { value: 'main', label: t('menu.sheet.main') },
            { value: 'side', label: t('menu.sheet.side') },
          ]}
        />
      ) : null}
      <View style={styles.search}>
        <Search size={17} color={colors.muted} strokeWidth={2.25} />
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          placeholder={t('plan.picker.search')}
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          accessibilityLabel={t('plan.picker.search')}
        />
      </View>
      {!isPending && sorted.length === 0 ? <Text style={text.lead}>{t('plan.picker.empty')}</Text> : null}
      <View style={styles.list}>
        {sorted.map((recipe, i) => {
          const bad = misfit(recipe.tasteConflicts, t, i18n.language);
          const asking = confirming === recipe.id;
          return (
            <Pressable
              key={recipe.id}
              disabled={update.isPending}
              onPress={() => (bad?.firm && !asking ? setConfirming(recipe.id!) : pick(recipe.id!))}
              style={[styles.pickRow, i < sorted.length - 1 && styles.divider, (asking || recipe.id === now) && { backgroundColor: colors.tint }]}
              accessibilityRole="button">
              <Thumbnail src={recipe.source?.thumbnail} style={[styles.pickThumb, bad && { opacity: 0.6 }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.label, { fontSize: 14 }]} numberOfLines={2}>
                  {recipe.title}
                </Text>
                {recipe.id === now ? <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>{t('plan.picker.now')}</Text> : null}
                {forSide && recipe.course === 'starter' && recipe.id !== now ? <Text style={styles.meta}>{t('menu.sheet.starter')}</Text> : null}
                {!suits(recipe.mealTypes) ? <Text style={styles.meta}>{t('plan.picker.otherMeal', { meal: t(`meal.${recipe.mealTypes?.[0] ?? 'lunch'}`).toLowerCase() })}</Text> : null}
                {bad ? (
                  <View style={styles.line}>
                    {bad.firm ? <ShieldAlert size={13} color={colors.action} strokeWidth={2.25} /> : null}
                    <Text style={[styles.meta, bad.firm && { color: colors.action, fontFamily: fonts.uiBold }]}>{bad.text}</Text>
                  </View>
                ) : null}
                {asking ? <Text style={[text.label, { fontSize: 12 }]}>{t('plan.picker.confirmFirm')}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {forSide ? (
        <Pressable style={styles.surprise} onPress={() => swapSide.mutate(ids, { onSuccess: onBack })} disabled={swapSide.isPending || update.isPending} accessibilityRole="button">
          {swapSide.isPending ? <ActivityIndicator size="small" color={colors.action} /> : <Wand2 size={16} color={colors.action} strokeWidth={2.25} />}
          <Text style={[text.label, { color: colors.action }]}>{t('plan.sheet.surprise')}</Text>
        </Pressable>
      ) : null}
      {update.isError || swapSide.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
    </View>
  );
}

/**
 * After a swap: why? One tap, or skip. "No nos gusta" asks what: one of its food groups, an
 * ingredient, or the whole dish.
 */
function SwapWhy({ recipe, entry, onDone }: { recipe: { id: string; title: string }; entry: MealPlanEntry; onDone: () => void }) {
  const { t } = useTranslation();
  const send = useSwapFeedback();
  const [dislike, setDislike] = useState(false);
  const [thanks, setThanks] = useState<string | null>(null);
  const meal = t(`meal.${entry.slot ?? 'dinner'}`).toLowerCase();
  const answer = (reason: SwapReason, what?: { kind: 'group' | 'ingredient' | 'dish'; value?: string }) =>
    send.mutate(
      { recipe: recipe.id, reason, whatKind: what?.kind, whatValue: what?.value, slot: entry.slot ?? 'dinner', date: entry.date! },
      { onSuccess: () => setThanks(what?.kind === 'dish' ? t('plan.why.swap.thanksDish') : t('plan.why.swap.thanks')) },
    );

  if (thanks) {
    return (
      <View style={{ gap: 14, alignItems: 'center', paddingVertical: 8 }}>
        <Check size={32} color={colors.action} strokeWidth={2.5} />
        <Text style={[text.body, { fontFamily: fonts.uiBold, textAlign: 'center' }]}>{thanks}</Text>
        <Button label={t('plan.why.swap.done')} onPress={onDone} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 2 }}>
        <Text style={styles.title}>{dislike ? t('plan.why.swap.whatTitle') : t('plan.why.swap.title')}</Text>
        <Text style={[text.small, { color: colors.muted }]}>{dislike ? recipe.title : t('plan.why.swap.hint', { title: recipe.title })}</Text>
      </View>
      {dislike ? (
        <DislikeWhat recipeId={recipe.id} disabled={send.isPending} onPick={(what) => answer('dislike', what)} />
      ) : (
        <View style={styles.wrap}>
          <Chip label={t('plan.why.swap.notToday')} onPress={() => answer('notToday')} />
          <Chip label={t('plan.why.swap.dislike')} onPress={() => setDislike(true)} />
          <Chip label={t('plan.why.swap.tooHeavy', { meal })} onPress={() => answer('tooHeavy')} />
          <Chip label={t('plan.why.swap.tooLight', { meal })} onPress={() => answer('tooLight')} />
          <Chip label={t('plan.why.swap.tooLong')} onPress={() => answer('tooLong')} />
        </View>
      )}
      {send.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          onPress={() => {
            void setPref(ASK_KEY, 'off');
            onDone();
          }}
          hitSlop={8}
          accessibilityRole="button">
          <Text style={[text.label, { color: colors.muted }]}>{t('plan.why.swap.never')}</Text>
        </Pressable>
        <Button label={t('plan.why.swap.skip')} tone="secondary" height={42} onPress={onDone} />
      </View>
    </View>
  );
}

function DislikeWhat({ recipeId, disabled, onPick }: { recipeId: string; disabled: boolean; onPick: (what: { kind: 'group' | 'ingredient' | 'dish'; value?: string }) => void }) {
  const { t } = useTranslation();
  const { data: recipe } = useRecipe(recipeId);
  const groups = sortGroups(recipe?.foodGroups ?? []);
  const seen = new Set<string>();
  const ingredients = (recipe?.ingredients ?? []).filter((i) => {
    if (i.optional || !i.canonicalKey || seen.has(i.canonicalKey)) return false;
    seen.add(i.canonicalKey);
    return true;
  });
  return (
    <View style={[{ gap: 10 }, disabled && { opacity: 0.6 }]}>
      <View style={styles.wrap}>
        <Chip label={t('plan.why.swap.wholeDish')} onPress={() => onPick({ kind: 'dish' })} />
      </View>
      {groups.length ? (
        <View style={styles.wrap}>
          {groups.map((group) => (
            <Chip key={group} label={t(`recipe.facts.group.${group}`)} onPress={() => onPick({ kind: 'group', value: group })} />
          ))}
        </View>
      ) : null}
      {ingredients.length ? (
        <View style={styles.wrap}>
          {ingredients.slice(0, 12).map((i) => (
            <Chip key={i.canonicalKey} label={i.name ?? i.rawText} onPress={() => onPick({ kind: 'ingredient', value: i.canonicalKey! })} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink },
  section: { fontFamily: fonts.display, fontSize: 17, lineHeight: 25, color: colors.ink },
  dishes: { borderWidth: 2, borderColor: colors.ink, borderRadius: 18, backgroundColor: colors.surface, overflow: 'hidden' },
  dish: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  dishDivider: { height: 1.5, backgroundColor: colors.line },
  role: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.action, textTransform: 'uppercase' },
  addSide: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -6, paddingVertical: 6, alignSelf: 'flex-start' },
  dishThumb: { width: 56, height: 56, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink },
  round: { width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  meta: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warning: { flexDirection: 'row', gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.tint },
  tile: {
    flex: 1,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  tileOn: { borderColor: colors.ink, borderWidth: 2, backgroundColor: colors.tint },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 18 },
  suggestion: { width: 190, borderRadius: 18, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, overflow: 'hidden' },
  suggestionPhoto: { height: 90, width: '100%', borderBottomWidth: 1.5, borderColor: colors.ink },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.tint },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, alignSelf: 'flex-start' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface },
  searchInput: { flex: 1, height: '100%', fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, padding: 0 },
  list: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 },
  pickThumb: { width: 48, height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
