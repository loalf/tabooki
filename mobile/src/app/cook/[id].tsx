import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, Check, List, MoonStar, Play, Sun, Timer as TimerIcon, Users, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { type Recipe, useRecipe } from '@/api/library';
import { useUpdateMeal } from '@/api/plan';
import { Button } from '@/components/Button';
import { Checklist } from '@/components/cook/Checklist';
import { Done } from '@/components/cook/Done';
import { type DockTimer, TimerChip, TimerDock } from '@/components/cook/Timers';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { findTimers, formatClock } from '@/lib/cook';
import { useCookSession, useNow } from '@/lib/cookSession';
import { formatWeekday } from '@/lib/format';
import { firstWord } from '@/lib/meal';
import { parseIsoDate } from '@/lib/week';
import { toast } from '@/lib/toast';
import { colors, fonts, tappable, text } from '@/theme';

/** Where cook mode was opened from, so "Volver a la receta" opens it in that tab. */
type From = 'recipe' | 'hoy' | 'menu';

/** `side` is the second dish of a two-dish meal; `date` and `slot` name the meal in the header then. */
type Params = { id: string; side?: string; date?: string; slot?: 'lunch' | 'dinner'; servings?: string; plan?: string; entry?: string; from?: From };

/**
 * "v3 · Cocinar": full screen, the screen kept on, one step at a time in big type. First the
 * ingredients to get ready, scaled to the servings; then the steps, with the timers they mention;
 * then "¡A disfrutar!" to rate it. Opened from the menu it knows the servings and the meal
 * (?servings=6&plan=…&entry=…): reaching the end counts it as cooked, and the rating goes to it.
 * A meal of two dishes (&side=…) cooks both at once: a switch under the header goes from one to
 * the other, each keeps its own step, and both dishes' timers stay in the corner.
 */
export default function Screen() {
  const { t } = useTranslation();
  const { id, side: sideId } = useLocalSearchParams<Params>();
  const recipe = useRecipe(id);
  const side = useRecipe(sideId ?? '');
  const [onSide, setOnSide] = useState(false);
  const insets = useSafeAreaInsets();

  // A side that can't be loaded (deleted since) leaves the main alone.
  if (!recipe.data || (sideId && !side.data && !side.isError)) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingHorizontal: 20, gap: 16 }]}>
        <RoundButton label={t('cook.close')} onPress={close}>
          <X size={20} color={colors.ink} strokeWidth={2.25} />
        </RoundButton>
        {recipe.isError ? (
          <Text style={text.lead}>{recipe.error instanceof ApiError && recipe.error.status === 404 ? t('recipe.notFound') : t('library.loadError')}</Text>
        ) : null}
      </View>
    );
  }
  const pair = side.data ? { main: recipe.data, side: side.data, onSide, switchTo: setOnSide } : undefined;
  const current = pair?.onSide ? pair.side : recipe.data;
  return <Cook key={current.id} recipe={current} pair={pair} />;
}

type Pair = { main: Recipe; side: Recipe; onSide: boolean; switchTo: (onSide: boolean) => void };

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function Cook({ recipe, pair }: { recipe: Recipe; pair?: Pair }) {
  const { t, i18n } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const insets = useSafeAreaInsets();
  const id = recipe.id!;
  const steps = recipe.steps ?? [];
  const ingredients = recipe.ingredients ?? [];
  const last = steps.length + 1;
  const session = useCookSession(id);
  const page = Math.min(session.page, last);
  const other = pair ? (pair.onSide ? pair.main : pair.side) : null;
  const otherSession = useCookSession(other?.id ?? '');
  const otherDone = other ? otherSession.page >= (other.steps?.length ?? 0) + 1 : true;
  const timers: DockTimer[] = [...session.timers, ...(other ? otherSession.timers.map((timer) => ({ ...timer, dish: firstWord(other.title) })) : [])];
  const stopTimer = (timer: number) => (session.timers.some((x) => x.id === timer) ? session.stopTimer(timer) : otherSession.stopTimer(timer));
  const servings = clampServings(Number(params.servings) || recipe.servings || 1);
  const factor = servings / (recipe.servings || servings);
  const meal = params.plan && params.entry ? { planId: params.plan, entry: params.entry } : null;
  const [showIngredients, setShowIngredients] = useState(false);
  const awake = useKeepAwake();
  const now = useNow(timers.some((timer) => timer.endsAt > Date.now()));
  const scroll = useRef<ScrollViewInstance>(null);

  const go = (next: number) => {
    session.setPage(Math.min(last, Math.max(0, next)));
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  // The end of the recipe (of either dish): from the menu, the meal now counts as cooked.
  const { mutate: markCooked } = useUpdateMeal();
  const marked = useRef(false);
  useEffect(() => {
    if (page !== last || !meal || marked.current) return;
    marked.current = true;
    markCooked({ ...meal, cooked: true });
  }, [page, last, meal, markCooked]);

  if (page === last) {
    const leave = (then: () => void) => () => {
      session.reset();
      if (other) otherSession.reset();
      then();
    };
    // While the other dish isn't done, the way on is to it; this one stays done until both are.
    const next = pair && other && !otherDone ? { title: other.title ?? '', go: () => pair.switchTo(!pair.onSide) } : undefined;
    return (
      <Done
        recipe={recipe}
        servings={servings}
        meal={meal}
        field={pair?.onSide ? 'sideRating' : 'rating'}
        next={next}
        onExit={leave(close)}
        onRecipe={leave(() => toRecipe(id, params.from))}
      />
    );
  }

  const step = page > 0 ? steps[page - 1] : null;
  // This step's timers that aren't going yet; those going are in the corner instead.
  const idle = step ? findTimers(step).filter((s) => !session.timers.some((timer) => timer.step === page && timer.seconds === s.seconds)) : [];
  const ready = session.checked.size;
  const readyText = t('cook.ready', { n: ready, total: ingredients.length });
  const servingsText = t('cook.forServings', { count: servings });
  const footerBottom = Math.max(insets.bottom, 16) + 8;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <RoundButton label={t('cook.close')} onPress={close}>
          <X size={20} color={colors.ink} strokeWidth={2.25} />
        </RoundButton>
        <Text style={styles.recipe} numberOfLines={1}>
          {pair && params.date && params.slot ? mealName(params.date, t(`meal.${params.slot}`), i18n.language) : recipe.title}
        </Text>
        {page === 0 ? (
          <Pressable onPress={awake.toggle} style={styles.wake} hitSlop={6} accessibilityRole="switch" accessibilityState={{ checked: awake.on }} accessibilityLabel={t(`cook.wake.${awake.on ? 'on' : 'off'}`)}>
            {awake.on ? <Sun size={15} color={colors.ink} strokeWidth={2.25} /> : <MoonStar size={15} color={colors.ink} strokeWidth={2.25} />}
            <Text style={styles.wakeText}>{t(`cook.wakeShort.${awake.on ? 'on' : 'off'}`)}</Text>
          </Pressable>
        ) : (
          <>
            <RoundButton label={t(`cook.wake.${awake.on ? 'on' : 'off'}`)} onPress={awake.toggle} role="switch" checked={awake.on}>
              {awake.on ? <Sun size={18} color={colors.ink} strokeWidth={2.25} /> : <MoonStar size={18} color={colors.ink} strokeWidth={2.25} />}
            </RoundButton>
            {ingredients.length ? (
              <RoundButton label={t('recipe.ingredients')} onPress={() => setShowIngredients(true)} outlined>
                <List size={20} color={colors.ink} strokeWidth={2.25} />
              </RoundButton>
            ) : null}
          </>
        )}
      </View>

      {pair ? <DishSwitch pair={pair} now={now} /> : null}

      <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: last }, (_, i) => (
          <View key={i} style={[styles.segment, { backgroundColor: i < page ? colors.ink : i === page ? colors.action : colors.line }]} />
        ))}
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingBottom: 24 + timers.length * 62 }]}>
        {page === 0 ? (
          <>
            <View style={styles.prepHead}>
              <Text style={styles.prepTitle} accessibilityRole="header">
                {t('cook.prepare')}
              </Text>
              {ingredients.length ? <Text style={styles.ready}>{readyText}</Text> : null}
            </View>
            <View style={styles.servings}>
              <Users size={15} color={colors.action} strokeWidth={2.25} />
              <Text style={styles.servingsText}>{factor !== 1 ? `${servingsText} (${t('cook.recipeIs', { count: recipe.servings })})` : servingsText}</Text>
            </View>
            {ingredients.length ? (
              <Checklist ingredients={ingredients} factor={factor} checked={session.checked} onToggle={session.toggle} />
            ) : (
              <Text style={text.lead}>{t('recipe.noIngredients')}</Text>
            )}
          </>
        ) : (
          <View accessibilityLiveRegion="polite">
            <Text style={styles.stepOf}>{[pair ? firstWord(recipe.title) : null, t('cook.stepOf', { n: page, total: steps.length })].filter(Boolean).join(' · ')}</Text>
            <Text style={styles.step}>{step}</Text>
            {idle.length ? (
              <View style={styles.chips}>
                {idle.map((timer) => (
                  <TimerChip key={timer.seconds} timer={timer} onStart={() => session.startTimer(timer.seconds, timer.label, page, recipe.title)} />
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Pinned to the bottom, so the step buttons and the timers' corner are always in reach. */}
      <View style={[styles.footer, { paddingBottom: footerBottom }]}>
        {page === 0 ? (
          <Button label={t('cook.start')} icon={Play} onPress={() => go(1)} height={BUTTON} style={{ flex: 1 }} />
        ) : (
          <>
            <Pressable onPress={() => go(page - 1)} style={({ pressed }) => [styles.back, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={t('cook.previous')}>
              <ArrowLeft size={24} color={colors.ink} strokeWidth={2.25} />
            </Pressable>
            <Button
              label={page === last - 1 ? t('cook.finish') : t('cook.next')}
              icon={page === last - 1 ? Check : ArrowRight}
              onPress={() => go(page + 1)}
              height={BUTTON}
              style={{ flex: 1 }}
            />
          </>
        )}
      </View>

      <TimerDock timers={timers} now={now} onStop={stopTimer} bottom={FOOTER_TOP + BUTTON + footerBottom + 12} />

      <Sheet open={showIngredients} onClose={() => setShowIngredients(false)} label={t('cook.closeIngredients')}>
        <View style={styles.sheetHead}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>{t('recipe.ingredients')}</Text>
            <Text style={styles.sheetSub}>
              {servingsText} · {readyText}
            </Text>
          </View>
          <RoundButton label={t('cook.closeIngredients')} onPress={() => setShowIngredients(false)}>
            <X size={20} color={colors.ink} strokeWidth={2.25} />
          </RoundButton>
        </View>
        <Checklist ingredients={ingredients} factor={factor} checked={session.checked} onToggle={session.toggle} />
      </Sheet>
    </View>
  );
}

/**
 * The two dishes of the meal, side by side: the one on screen raised, the other showing where it
 * is, or its timer while one is going (so a side in the oven isn't forgotten).
 */
function DishSwitch({ pair, now }: { pair: Pair; now: number }) {
  return (
    <View style={styles.switch} accessibilityRole="tablist">
      <DishTab recipe={pair.main} active={!pair.onSide} now={now} onPress={() => pair.switchTo(false)} />
      <DishTab recipe={pair.side} active={pair.onSide} now={now} onPress={() => pair.switchTo(true)} />
    </View>
  );
}

function DishTab({ recipe, active, now, onPress }: { recipe: Recipe; active: boolean; now: number; onPress: () => void }) {
  const { t } = useTranslation();
  const session = useCookSession(recipe.id!);
  const total = recipe.steps?.length ?? 0;
  const timer = active ? undefined : [...session.timers].sort((a, b) => a.endsAt - b.endsAt)[0];
  const status = session.page === 0 ? t('cook.ingredientsShort') : session.page > total ? t('cook.dishDone') : t('cook.stepOf', { n: session.page, total });
  return (
    <Pressable
      onPress={onPress}
      disabled={active}
      style={[styles.tab, active && styles.tabActive]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={active ? recipe.title : t('cook.switchTo', { dish: recipe.title })}>
      <Thumbnail src={recipe.source?.thumbnail} style={styles.tabThumb} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.tabTitle, !active && { color: colors.muted }]} numberOfLines={1}>
          {recipe.title}
        </Text>
        {timer ? (
          <View style={styles.tabTimer}>
            <TimerIcon size={13} color={colors.action} strokeWidth={2.5} />
            <Text style={[styles.tabSub, { color: colors.action, fontFamily: fonts.uiBold }]} numberOfLines={1}>
              {timer.endsAt <= now ? t('cook.timeUp') : t('cook.timerShort', { clock: formatClock((timer.endsAt - now) / 1000), n: timer.step })}
            </Text>
          </View>
        ) : (
          <Text style={styles.tabSub} numberOfLines={1}>
            {status}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** "Domingo 29 · comida". */
function mealName(date: string, slotName: string, language: string) {
  const day = formatWeekday(date, language);
  return `${day.charAt(0).toLocaleUpperCase(language)}${day.slice(1)} ${parseIsoDate(date).getDate()} · ${slotName.toLocaleLowerCase(language)}`;
}

/** Back to the recipe, in the tab cook mode was opened from. */
function toRecipe(id: string, from: From | undefined) {
  if (from === 'recipe') return close();
  const href: Href =
    from === 'hoy' ? { pathname: '/receta/[id]', params: { id } } : from === 'menu' ? { pathname: '/menu/receta/[id]', params: { id } } : { pathname: '/recetas/[id]', params: { id } };
  router.replace(href);
}

function clampServings(n: number) {
  return Math.min(50, Math.max(1, Math.round(n)));
}

/** The screen stays on while cooking, unless turned off here (the sun): hands are busy. */
function useKeepAwake() {
  const { t } = useTranslation();
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (!on) return;
    void activateKeepAwakeAsync(KEEP_AWAKE).catch(() => setOn(false));
    return () => void deactivateKeepAwake(KEEP_AWAKE);
  }, [on]);
  return {
    on,
    toggle: () => {
      setOn(!on);
      toast({ title: t(`cook.wake.${on ? 'off' : 'on'}`), icon: on ? MoonStar : Sun });
    },
  };
}

const KEEP_AWAKE = 'cook';
const BUTTON = 56;
const FOOTER_TOP = 8;

function RoundButton({
  label,
  onPress,
  outlined = false,
  role = 'button',
  checked,
  children,
}: {
  label: string;
  onPress: () => void;
  outlined?: boolean;
  role?: 'button' | 'switch';
  checked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.round, outlined && styles.roundOutlined, pressed && { opacity: 0.7 }]}
      accessibilityRole={role}
      accessibilityState={role === 'switch' ? { checked } : undefined}
      accessibilityLabel={label}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  recipe: { flex: 1, fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink, paddingLeft: 2 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  roundOutlined: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink },
  wake: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.sunk },
  wakeText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.ink },
  progress: { flexDirection: 'row', gap: 5, paddingHorizontal: 16, paddingTop: 14 },
  switch: { flexDirection: 'row', gap: 4, marginHorizontal: 16, marginTop: 12, padding: 3, borderRadius: 20, backgroundColor: colors.sunk },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 17, borderWidth: 2, borderColor: 'transparent' },
  tabActive: { backgroundColor: colors.surface, borderColor: colors.ink },
  tabThumb: { width: 30, height: 30, borderRadius: 15 },
  tabTitle: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 18, color: colors.ink },
  tabSub: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  tabTimer: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  segment: { flex: 1, height: 5, borderRadius: 3 },
  content: { paddingHorizontal: 20, paddingTop: 24 },
  prepHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  prepTitle: { flex: 1, fontFamily: fonts.display, fontSize: 28, lineHeight: 37, color: colors.ink },
  ready: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted, paddingBottom: 2 },
  servings: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', marginTop: 14, marginBottom: 12, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.tint },
  servingsText: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 18, color: colors.ink },
  stepOf: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.8, color: colors.action, textTransform: 'uppercase', marginBottom: 18 },
  step: { fontFamily: fonts.uiMedium, fontSize: 24, lineHeight: 35, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 22 },
  footer: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: FOOTER_TOP, backgroundColor: colors.bg },
  back: { ...tappable(), width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ translateY: 3 }], boxShadow: `0 0 0 ${colors.ink}` },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink },
  sheetSub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
});
