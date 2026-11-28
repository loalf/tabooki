import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, ArrowRight, Check, List, MoonStar, Play, Sun, Users, X } from 'lucide-react-native';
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
import { TimerChip, TimerDock } from '@/components/cook/Timers';
import { Sheet } from '@/components/Sheet';
import { findTimers } from '@/lib/cook';
import { useCookSession, useNow } from '@/lib/cookSession';
import { toast } from '@/lib/toast';
import { colors, fonts, tappable, text } from '@/theme';

/** Where cook mode was opened from, so "Volver a la receta" opens it in that tab. */
type From = 'recipe' | 'hoy' | 'menu';

type Params = { id: string; servings?: string; plan?: string; entry?: string; from?: From };

/**
 * "v3 · Cocinar": full screen, the screen kept on, one step at a time in big type. First the
 * ingredients to get ready, scaled to the servings; then the steps, with the timers they mention;
 * then "¡A disfrutar!" to rate it. Opened from the menu it knows the servings and the meal
 * (?servings=6&plan=…&entry=…): reaching the end counts it as cooked, and the rating goes to it.
 */
export default function Screen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<Params>();
  const recipe = useRecipe(id);
  const insets = useSafeAreaInsets();

  if (!recipe.data) {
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
  return <Cook recipe={recipe.data} />;
}

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

function Cook({ recipe }: { recipe: Recipe }) {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const insets = useSafeAreaInsets();
  const id = recipe.id!;
  const steps = recipe.steps ?? [];
  const ingredients = recipe.ingredients ?? [];
  const last = steps.length + 1;
  const session = useCookSession(id);
  const page = Math.min(session.page, last);
  const servings = clampServings(Number(params.servings) || recipe.servings || 1);
  const factor = servings / (recipe.servings || servings);
  const meal = params.plan && params.entry ? { planId: params.plan, entry: params.entry } : null;
  const [showIngredients, setShowIngredients] = useState(false);
  const awake = useKeepAwake();
  const now = useNow(session.timers.some((timer) => timer.endsAt > Date.now()));
  const scroll = useRef<ScrollViewInstance>(null);

  const go = (next: number) => {
    session.setPage(Math.min(last, Math.max(0, next)));
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  // The end of the recipe: from the menu, the meal now counts as cooked.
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
      then();
    };
    return <Done recipe={recipe} servings={servings} meal={meal} onExit={leave(close)} onRecipe={leave(() => toRecipe(id, params.from))} />;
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
          {recipe.title}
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

      <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: last }, (_, i) => (
          <View key={i} style={[styles.segment, { backgroundColor: i < page ? colors.ink : i === page ? colors.action : colors.line }]} />
        ))}
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={[styles.content, { paddingBottom: 24 + session.timers.length * 62 }]}>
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
            <Text style={styles.stepOf}>{t('cook.stepOf', { n: page, total: steps.length })}</Text>
            <Text style={styles.step}>{step}</Text>
            {idle.length ? (
              <View style={styles.chips}>
                {idle.map((timer) => (
                  <TimerChip key={timer.seconds} timer={timer} onStart={() => session.startTimer(timer.seconds, timer.label, page)} />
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

      <TimerDock timers={session.timers} now={now} onStop={session.stopTimer} bottom={FOOTER_TOP + BUTTON + footerBottom + 12} />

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
