import { router } from 'expo-router';
import { ArrowLeft, ArrowRight, CalendarSync, Check, Info, Plus, TriangleAlert, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMealPlan, useRegenerateMealPlan } from '@/api/plan';
import {
  type Diet,
  type Strength,
  type TasteAnswers,
  type TasteDraft,
  type TasteImpact,
  type TasteRules,
  useSaveTaste,
  useTasteDraft,
  useTasteImpact,
  useTasteProfile,
} from '@/api/taste';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { NotesCard, RuleCard, Summary } from '@/components/taste/Rules';
import type { FoodGroup } from '@/lib/facts';
import { impactWarnings } from '@/lib/taste';
import { mondayOf, today } from '@/lib/week';
import { colors, fonts, tappable, text } from '@/theme';

const STEPS = ['diet', 'avoid', 'protein', 'meals', 'more', 'spice', 'other'] as const;

/** Food groups people usually leave out, in the order they think of them. */
const AVOID_GROUPS: FoodGroup[] = ['fish', 'shellfish', 'pork', 'red_meat', 'poultry', 'processed_meat', 'cheese', 'dairy', 'egg', 'gluten', 'tree_nuts', 'peanuts', 'soy', 'sesame', 'alcohol'];
/** Allergies no food group covers (App\Taste\ExcludedAllergen): only the recipes' foods can tell. */
const AVOID_ALLERGENS = ['celery', 'mustard', 'sulphites', 'lupin', 'molluscs'] as const;
/** Common dislikes that aren't food groups: the model maps them onto ingredients. */
const AVOID_OTHERS = ['mushrooms', 'coriander', 'olives', 'onion', 'eggplant'] as const;
const MORE = ['legumes', 'vegetables', 'salads', 'soups', 'rice', 'pasta', 'fish', 'asian', 'mexican', 'italian'] as const;

type Stage =
  | { kind: 'questions'; step: number }
  | { kind: 'followUps'; draft: TasteDraft }
  | { kind: 'review'; draft: TasteDraft }
  | { kind: 'saved' };

/**
 * "v3 · Gustos · pregunta" and "· lo que entendimos": the questions one per screen (all tappable
 * and skippable, then a free-text one), the model's doubts if it has any, then every rule it
 * understood to remove what's wrong before saving. Starts from the answers given last time.
 */
export default function TasteQuestions() {
  const profile = useTasteProfile();
  if (profile.isPending) return <View style={styles.screen} />;
  return <Flow initial={(profile.data?.answers as TasteAnswers | undefined) ?? {}} />;
}

function Flow({ initial }: { initial: TasteAnswers }) {
  const { t } = useTranslation();
  const [answers, setAnswers] = useState<TasteAnswers>(initial);
  const [stage, setStage] = useState<Stage>({ kind: 'questions', step: 0 });
  const draft = useTasteDraft();

  const compile = (next: TasteAnswers) =>
    draft.mutate(next, {
      onSuccess: (result) => setStage(result.questions?.length && !next.followUps ? { kind: 'followUps', draft: result } : { kind: 'review', draft: result }),
    });

  if (draft.isPending) {
    return (
      <Frame>
        <View style={styles.thinking} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.action} size="large" />
          <Text style={styles.thinkingTitle}>{t('taste.thinking')}</Text>
          <Text style={text.lead}>{t('taste.thinkingHint')}</Text>
        </View>
      </Frame>
    );
  }

  switch (stage.kind) {
    case 'questions':
      return (
        <Questions
          answers={answers}
          step={stage.step}
          error={draft.isError}
          onChange={(patch) => setAnswers((current) => ({ ...current, ...patch }))}
          onStep={(step) => (step < 0 ? router.back() : step >= STEPS.length ? compile(answers) : setStage({ kind: 'questions', step }))}
        />
      );
    case 'followUps':
      return (
        <FollowUps
          draft={stage.draft}
          onDone={(followUps) => {
            const next = { ...answers, followUps };
            setAnswers(next);
            compile(next);
          }}
          onSkip={() => setStage({ kind: 'review', draft: stage.draft })}
        />
      );
    case 'review':
      return <Review answers={answers} draft={stage.draft} onBack={() => setStage({ kind: 'questions', step: 0 })} onSaved={() => setStage({ kind: 'saved' })} />;
    case 'saved':
      return <Saved />;
  }
}

/** The screen: "← Gustos de la casa", what scrolls, and the buttons pinned at the bottom. */
function Frame({ eyebrow, progress, children, footer }: { eyebrow?: string; progress?: { at: number; of: number }; children: ReactNode; footer?: ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12 }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8} accessibilityRole="button">
          <ArrowLeft size={20} color={colors.ink} strokeWidth={2.25} />
          <Text style={styles.backText}>{t('taste.title')}</Text>
        </Pressable>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        {progress ? (
          <View style={styles.progress} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: progress.of }, (_, i) => (
              <View key={i} style={[styles.segment, { backgroundColor: i < progress.at ? colors.ink : i === progress.at ? colors.action : colors.line }]} />
            ))}
          </View>
        ) : null}
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>{footer}</View> : null}
    </View>
  );
}

function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function BackButton({ onPress, label }: { onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.round, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={label}>
      <ArrowLeft size={24} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

function Questions({
  answers,
  step,
  error,
  onChange,
  onStep,
}: {
  answers: TasteAnswers;
  step: number;
  error: boolean;
  onChange: (patch: Partial<TasteAnswers>) => void;
  onStep: (step: number) => void;
}) {
  const { t } = useTranslation();
  const name = STEPS[step];
  const last = step === STEPS.length - 1;
  return (
    <Frame
      eyebrow={t('taste.q.progress', { step: step + 1, total: STEPS.length })}
      progress={{ at: step, of: STEPS.length }}
      footer={
        <>
          <BackButton onPress={() => onStep(step - 1)} label={t('common.back')} />
          <Button label={last ? t('taste.q.finish') : t('taste.q.next')} icon={last ? Check : ArrowRight} onPress={() => onStep(step + 1)} height={56} style={{ flex: 1 }} />
        </>
      }>
      <Heading title={t(`taste.q.${name}.title`)} hint={t(`taste.q.${name}.hint`)} />
      {error && last ? <Text style={[text.small, { color: colors.action }]}>{t('taste.draftError')}</Text> : null}

      {name === 'diet' ? (
        <Options
          value={answers.diet ?? null}
          options={[null, 'pescatarian', 'vegetarian', 'vegan'] as (Diet | null)[]}
          label={(value) => t(`taste.q.diet.${value ?? 'omnivore'}`)}
          onChange={(diet) => onChange({ diet })}
        />
      ) : name === 'avoid' ? (
        <Avoid value={answers.avoid ?? []} onChange={(avoid) => onChange({ avoid })} />
      ) : name === 'protein' ? (
        <View style={{ gap: 20 }}>
          <Options
            value={answers.animalProteinMax ?? null}
            options={[null, 2, 4]}
            label={(value) => (value == null ? t('taste.q.protein.noLimit') : t('taste.q.protein.atMost', { count: value }))}
            onChange={(animalProteinMax) => onChange({ animalProteinMax })}
          />
          {answers.animalProteinMax != null ? (
            <Pressable
              onPress={() => onChange({ eggsAndDairyCount: !answers.eggsAndDairyCount })}
              style={styles.check}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!answers.eggsAndDairyCount }}>
              <View style={[styles.box, answers.eggsAndDairyCount && styles.boxOn]}>{answers.eggsAndDairyCount ? <Check size={16} color={colors.onAction} strokeWidth={3} /> : null}</View>
              <Text style={[text.body, { flex: 1, fontFamily: fonts.uiBold }]}>{t('taste.q.protein.eggsAndDairy')}</Text>
            </Pressable>
          ) : null}
          <View style={{ gap: 10 }}>
            <Text style={text.label}>{t('taste.q.protein.fishMin')}</Text>
            <View style={styles.wrap}>
              {[null, 1, 2, 3].map((value) => (
                <Chip
                  key={value ?? 0}
                  on={(answers.fishMin ?? null) === value}
                  label={value == null ? t('taste.q.protein.fishAny') : t('taste.q.protein.times', { count: value })}
                  onPress={() => onChange({ fishMin: value })}
                />
              ))}
            </View>
          </View>
        </View>
      ) : name === 'meals' ? (
        <Options value={answers.meals ?? null} options={['heavyLunch', 'same', 'heavyDinner'] as const} label={(value) => t(`taste.q.meals.${value}`)} onChange={(meals) => onChange({ meals })} />
      ) : name === 'more' ? (
        <View style={styles.wrap}>
          {MORE.filter((item) => item !== 'fish' || !(answers.avoid ?? []).some((a) => a.item === 'fish')).map((item) => {
            const more = answers.more ?? [];
            const on = more.includes(item);
            return <Chip key={item} on={on} label={t(`taste.q.more.${item}`)} onPress={() => onChange({ more: on ? more.filter((m) => m !== item) : [...more, item] })} />;
          })}
        </View>
      ) : name === 'spice' ? (
        <Options value={answers.spice ?? null} options={['none', 'mild', 'any'] as const} label={(value) => t(`taste.q.spice.${value}`)} onChange={(spice) => onChange({ spice })} />
      ) : (
        <TextInput
          value={answers.other ?? ''}
          onChangeText={(other) => onChange({ other })}
          placeholder={t('taste.q.other.placeholder')}
          placeholderTextColor={colors.muted}
          multiline
          maxLength={2000}
          textAlignVertical="top"
          style={[styles.field, { minHeight: 150, paddingTop: 14 }]}
          accessibilityLabel={t('taste.q.other.title')}
        />
      )}
    </Frame>
  );
}

/** One choice of a few, as big rows (null is an option too: "no limit", "eat anything"). */
function Options<T extends string | number | null>({ value, options, label, onChange }: { value: T | null; options: readonly T[]; label: (value: T) => string; onChange: (value: T) => void }) {
  return (
    <View style={{ gap: 10 }} accessibilityRole="radiogroup">
      {options.map((option) => {
        const on = value === option;
        return (
          <Pressable key={String(option)} onPress={() => onChange(option)} style={[styles.option, on && styles.optionOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
            <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
            <Text style={styles.optionText}>{label(option)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Avoided = NonNullable<TasteAnswers['avoid']>[number];

/** What they don't eat: tap the usual ones or type another; each chosen one says dislike or allergy. */
function Avoid({ value, onChange }: { value: Avoided[]; onChange: (value: Avoided[]) => void }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const has = (item: string) => value.some((v) => v.item === item);
  const others = AVOID_OTHERS.map((key) => t(`taste.q.avoid.others.${key}`));
  const labelOf = (item: string) =>
    (AVOID_GROUPS as string[]).includes(item) ? t(`recipe.facts.group.${item}`) : (AVOID_ALLERGENS as readonly string[]).includes(item) ? t(`recipe.allergen.${item}`) : item;
  // An allergen is usually an allergy, so it starts as one.
  const add = (item: string, custom: boolean, strength: Strength = 'avoid') => onChange([...value, { item, strength, ...(custom ? { custom: true } : {}) }]);
  const remove = (item: string) => onChange(value.filter((v) => v.item !== item));
  const setStrength = (item: string, strength: Strength) => onChange(value.map((v) => (v.item === item ? { ...v, strength } : v)));
  const addTyped = () => {
    const item = typed.trim().toLowerCase();
    if (item && !has(item)) add(item, true);
    setTyped('');
  };

  return (
    <View style={{ gap: 14 }}>
      {value.map((v) => (
        <View key={v.item} style={styles.chosen}>
          <Text style={styles.chosenText} numberOfLines={1}>
            {labelOf(v.item)}
          </Text>
          <View style={styles.strength} accessibilityRole="radiogroup" accessibilityLabel={labelOf(v.item)}>
            {(['avoid', 'never'] as const).map((strength) => {
              const on = v.strength === strength;
              return (
                <Pressable
                  key={strength}
                  onPress={() => setStrength(v.item, strength)}
                  style={[styles.strengthOption, on && { backgroundColor: strength === 'never' ? colors.action : colors.ink }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}>
                  <Text style={[styles.strengthText, on && { color: colors.onAction }]}>{strength === 'never' ? t('taste.v3.allergy') : t('taste.q.avoid.avoid')}</Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={() => remove(v.item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t('taste.review.remove')}: ${labelOf(v.item)}`}>
            <X size={19} color={colors.muted} strokeWidth={2.25} />
          </Pressable>
        </View>
      ))}
      <View style={styles.wrap}>
        {AVOID_GROUPS.filter((g) => !has(g)).map((group) => (
          <Pill key={group} label={t(`recipe.facts.group.${group}`)} onPress={() => add(group, false)} />
        ))}
        {AVOID_ALLERGENS.filter((a) => !has(a)).map((allergen) => (
          <Pill key={allergen} label={t(`recipe.allergen.${allergen}`)} onPress={() => add(allergen, false, 'never')} />
        ))}
        {others
          .filter((o) => !has(o))
          .map((item) => (
            <Pill key={item} label={item} onPress={() => add(item, true)} />
          ))}
      </View>
      <View style={styles.addRow}>
        <Plus size={18} color={colors.muted} strokeWidth={2.25} />
        <TextInput
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={addTyped}
          onBlur={addTyped}
          placeholder={t('taste.q.avoid.add')}
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          maxLength={40}
          style={styles.addInput}
          accessibilityLabel={t('taste.q.avoid.add')}
        />
      </View>
    </View>
  );
}

function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  );
}

/** What the model wasn't sure about: a few multiple-choice questions, once. */
function FollowUps({ draft, onDone, onSkip }: { draft: TasteDraft; onDone: (answers: { question: string; answer: string }[]) => void; onSkip: () => void }) {
  const { t } = useTranslation();
  const questions = draft.questions ?? [];
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const complete = questions.every((_, i) => answers[i]);
  return (
    <Frame
      footer={
        <>
          <Button label={t('taste.followUps.skip')} tone="secondary" onPress={onSkip} height={56} style={{ flex: 1 }} />
          <Button
            label={t('taste.q.next')}
            icon={ArrowRight}
            disabled={!complete}
            onPress={() => onDone(questions.map((q, i) => ({ question: q.question, answer: answers[i] })))}
            height={56}
            style={{ flex: 1.6 }}
          />
        </>
      }>
      <Heading title={t('taste.followUps.title')} hint={t('taste.followUps.hint')} />
      {questions.map((q, i) => (
        <View key={q.question} style={{ gap: 10 }}>
          <Text style={[text.body, { fontFamily: fonts.uiBold }]}>{q.question}</Text>
          <View style={styles.wrap}>
            {q.options.map((option) => (
              <Chip key={option} label={option} on={answers[i] === option} onPress={() => setAnswers({ ...answers, [i]: option })} />
            ))}
          </View>
        </View>
      ))}
    </Frame>
  );
}

/** "Esto es lo que entendimos": every rule with what it leaves out; remove what's wrong, then save. */
function Review({ answers, draft, onBack, onSaved }: { answers: TasteAnswers; draft: TasteDraft; onBack: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const [rules, setRules] = useState<TasteRules>(draft.rules as TasteRules);
  const [impact, setImpact] = useState<TasteImpact | undefined>(draft.impact);
  // Written by the model for the rules it made: once one is removed, it no longer says what's left.
  const [summary, setSummary] = useState(draft.summary ?? null);
  const recount = useTasteImpact();
  const save = useSaveTaste();
  const language = i18n.language.startsWith('en') ? 'en' : 'es';
  const warnings = impactWarnings(impact, t);

  const change = (next: TasteRules) => {
    setRules(next);
    setSummary(null);
    recount.mutate(next, { onSuccess: setImpact });
  };

  return (
    <Frame
      eyebrow={t('taste.v3.lastStep')}
      progress={{ at: STEPS.length, of: STEPS.length + 1 }}
      footer={
        <>
          <Button label={t('taste.v3.change')} icon={ArrowLeft} tone="secondary" onPress={onBack} height={56} style={{ flex: 1 }} />
          <Button
            label={t('common.save')}
            icon={Check}
            busy={save.isPending}
            onPress={() => save.mutate({ answers, rules, notes: draft.notes ?? null, summary }, { onSuccess: onSaved })}
            height={56}
            style={{ flex: 1.4 }}
          />
        </>
      }>
      <Heading title={t('taste.v3.reviewTitle')} />
      {draft.fallback ? (
        <View style={styles.info}>
          <Info size={17} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1 }]}>{t('taste.review.fallback')}</Text>
        </View>
      ) : null}
      {summary ? <Summary summary={summary[language]} eyebrow={false} /> : draft.summary ? <Text style={text.lead}>{t('taste.review.summaryLater')}</Text> : null}
      {warnings.map((warning) => (
        <View key={warning} style={styles.warning}>
          <TriangleAlert size={17} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1 }]}>{warning}</Text>
        </View>
      ))}
      <RuleCard rules={rules} impact={impact} onRemove={(line) => change(line.without())} />
      {draft.notes ? <NotesCard notes={draft.notes} impact={null} /> : null}
      {impact && impact.unread > 0 ? <Text style={text.lead}>{t('taste.review.unread', { count: impact.unread })}</Text> : null}
      {save.isError ? <Text style={[text.small, { color: colors.action }]}>{t('taste.saveError')}</Text> : null}
    </Frame>
  );
}

/** Saved. This week's menu was planned before: offer to plan it again with the new likings. */
function Saved() {
  const { t } = useTranslation();
  const plan = useMealPlan(mondayOf(today()));
  const regenerate = useRegenerateMealPlan();
  // No menu this week: nothing to plan again.
  const nothingToRedo = !plan.isPending && !plan.data?.id;
  useEffect(() => {
    if (nothingToRedo) router.back();
  }, [nothingToRedo]);
  if (plan.isPending || nothingToRedo) return <Frame>{null}</Frame>;
  return (
    <Frame
      footer={
        <>
          <Button label={t('taste.saved.notNow')} tone="secondary" onPress={() => router.back()} height={56} style={{ flex: 1 }} />
          <Button
            label={t('taste.saved.redo')}
            icon={CalendarSync}
            busy={regenerate.isPending}
            onPress={() => regenerate.mutate(plan.data!.id!, { onSuccess: () => (router.back(), router.navigate('/menu')) })}
            height={56}
            style={{ flex: 1.4 }}
          />
        </>
      }>
      <Heading title={t('taste.saved.title')} hint={t('taste.saved.text')} />
    </Frame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingBottom: 32, gap: 18 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 36 },
  backText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.6, color: colors.action, textTransform: 'uppercase', marginBottom: -8 },
  progress: { flexDirection: 'row', gap: 5 },
  segment: { flex: 1, height: 5, borderRadius: 3 },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, color: colors.ink },
  hint: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 23, color: colors.muted },
  footer: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1.5, borderTopColor: colors.line, backgroundColor: colors.bg },
  round: { ...tappable(), width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ translateY: 3 }], boxShadow: `0 0 0 ${colors.ink}` },
  thinking: { alignItems: 'center', gap: 12, paddingVertical: 60 },
  thinkingTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink, textAlign: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 58, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.surface },
  optionOn: { borderColor: colors.ink, backgroundColor: colors.tint },
  optionText: { flex: 1, fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  radioOn: { borderColor: colors.action },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.action },
  check: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.ink },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingLeft: 16, paddingRight: 14, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  chosenText: { flex: 1, fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  strength: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 12, backgroundColor: colors.sunk },
  strengthOption: { height: 32, paddingHorizontal: 11, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  strengthText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.muted },
  pill: { height: 36, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, justifyContent: 'center' },
  pillText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 54, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  addInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  field: { borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, paddingHorizontal: 14, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 22, color: colors.ink },
  info: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.sunk },
  warning: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.yolk, backgroundColor: '#FDEBC4' },
});
