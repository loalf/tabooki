import { router } from 'expo-router';
import { ClipboardPaste, ListPlus, Minus, Pencil, Plus, Timer, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type IngredientInput, type Recipe, type RecipePatch, useUpdateRecipe } from '@/api/library';
import { Chip } from '@/components/Chip';
import { Segmented } from '@/components/Segmented';
import { GroupSheet, IngredientSheet, PasteSheet, StepSheet } from '@/components/edit/Sheets';
import { Grip, move, ReorderList, ReorderRow } from '@/components/edit/Reorder';
import { findTimers, formatDuration } from '@/lib/cook';
import { formatAmount, parseLine, shortUnit } from '@/lib/ingredientLine';
import { textToIngredients, textToSteps } from '@/lib/recipeText';
import { toast } from '@/lib/toast';
import { colors, fonts } from '@/theme';

type MealType = 'lunch' | 'dinner';
const MEAL_TYPES: MealType[] = ['lunch', 'dinner'];

type Line = IngredientInput & { key: string };
type Group = { key: string; name: string | null; lines: Line[] };
type Step = { key: string; text: string };

let nextKey = 1;
const newKey = () => `k${nextKey++}`;

/** The recipe's lines in their groups, in order: consecutive lines with the same heading. */
function toGroups(ingredients: IngredientInput[]): Group[] {
  const groups: Group[] = [];
  for (const ingredient of ingredients) {
    const name = ingredient.groupName?.trim() || null;
    const last = groups.at(-1);
    const line = { ...ingredient, key: newKey() };
    if (last && last.name === name) last.lines.push(line);
    else groups.push({ key: newKey(), name, lines: [line] });
  }
  // Somewhere to add the first ones, when there are none or only grouped ones.
  if (!groups.some((g) => g.name === null)) groups.unshift({ key: newKey(), name: null, lines: [] });
  return groups;
}

function toIngredients(groups: Group[]): IngredientInput[] {
  return groups.flatMap((g) => g.lines.map(({ key: _key, ...line }) => ({ ...line, groupName: g.name })));
}

/** A typed line with its parts, as the add sheet and "Pegar varios" save it. */
function withParts(line: IngredientInput): IngredientInput {
  if (line.name) return line;
  const parts = parseLine(line.rawText);
  return { ...line, quantity: parts.quantity, unit: parts.unit, name: parts.name || null, prep: parts.prep, optional: line.optional || parts.optional };
}

const minutes = (value: string) => (value.trim() === '' ? null : Math.min(1440, Math.max(0, Math.round(Number(value)))));

/**
 * "v3 · Receta · editar": title, servings, times and meals; the ingredients in their groups and the
 * steps, each added, changed or deleted (swipe left) one by one, moved by their grip, or pasted in
 * bulk. Saving it also marks the recipe as checked. Only what changed is sent, so a save that
 * touches nothing doesn't have the recipe read or translated again.
 */
export function RecipeEditor({ recipe }: { recipe: Recipe }) {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const update = useUpdateRecipe(recipe.id!);
  const language = recipe.language ?? 'es';

  const [title, setTitle] = useState(recipe.title ?? '');
  const [servings, setServings] = useState(Math.min(50, Math.max(1, recipe.servings || 4)));
  const [prep, setPrep] = useState(recipe.prepMinutes?.toString() ?? '');
  const [cook, setCook] = useState(recipe.cookMinutes?.toString() ?? '');
  const [mealTypes, setMealTypes] = useState<MealType[]>((recipe.mealTypes as MealType[] | undefined) ?? MEAL_TYPES);
  const [course, setCourse] = useState<Course | null>(recipe.course ?? null);
  const [groups, setGroups] = useState<Group[]>(() => toGroups(recipe.ingredients ?? []));
  const [steps, setSteps] = useState<Step[]>(() => (recipe.steps ?? []).map((text) => ({ key: newKey(), text })));

  // Which sheet is open: a line (group + index, or index -1 to add), a step, a paste, a group.
  const [lineSheet, setLineSheet] = useState<{ group: string; index: number } | null>(null);
  const [stepSheet, setStepSheet] = useState<number | null>(null);
  const [paste, setPaste] = useState<'ingredients' | 'steps' | null>(null);
  const [groupSheet, setGroupSheet] = useState<string | 'new' | null>(null);

  const original = useRef({
    title: recipe.title ?? '',
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes ?? null,
    cookMinutes: recipe.cookMinutes ?? null,
    mealTypes: [...((recipe.mealTypes as MealType[] | undefined) ?? MEAL_TYPES)].sort().join(),
    course: recipe.course ?? null,
    ingredients: JSON.stringify(toIngredients(toGroups(recipe.ingredients ?? []))),
    steps: JSON.stringify(recipe.steps ?? []),
  }).current;

  const changes = useMemo(() => {
    const patch: Partial<RecipePatch> = {};
    if (title.trim() !== original.title) patch.title = title.trim();
    if (servings !== original.servings) patch.servings = servings;
    if (minutes(prep) !== original.prepMinutes) patch.prepMinutes = minutes(prep);
    if (minutes(cook) !== original.cookMinutes) patch.cookMinutes = minutes(cook);
    if ([...mealTypes].sort().join() !== original.mealTypes) patch.mealTypes = mealTypes;
    if (course !== original.course) patch.course = course;
    const ingredients = toIngredients(groups);
    if (JSON.stringify(ingredients) !== original.ingredients) patch.ingredients = ingredients;
    const stepTexts = steps.map((s) => s.text);
    if (JSON.stringify(stepTexts) !== original.steps) patch.steps = stepTexts;
    return patch;
  }, [title, servings, prep, cook, mealTypes, course, groups, steps, original]);
  const dirty = Object.keys(changes).length > 0;

  const save = () => {
    // Saving the editor means someone has looked at it.
    update.mutate(
      { ...changes, ...(recipe.needsReview ? { needsReview: false } : {}) },
      {
        onSuccess: () => router.back(),
        onError: () => toast({ title: t('recipe.form.saveError'), tone: 'error' }),
      },
    );
  };

  const cancel = () => {
    if (!dirty) return router.back();
    Alert.alert(t('editor.discard.title'), t('editor.discard.message'), [
      { text: t('editor.discard.keep'), style: 'cancel' },
      { text: t('editor.discard.confirm'), style: 'destructive', onPress: () => router.back() },
    ]);
  };

  // Android's back button asks too, instead of dropping the changes.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => subscription.remove();
  }, [cancel]);

  // Ingredients.
  const setGroup = (key: string, change: (group: Group) => Group | null) =>
    setGroups((all) => all.flatMap((g) => (g.key === key ? (change(g) ?? []) : [g])));
  const editing = lineSheet ? groups.find((g) => g.key === lineSheet.group) : undefined;
  const editingLine = editing && lineSheet && lineSheet.index >= 0 ? editing.lines[lineSheet.index] : null;
  const ingredientCount = groups.reduce((n, g) => n + g.lines.length, 0);

  const addPasted = (text: string) => {
    const lines = textToIngredients(text).map(withParts);
    setGroups((all) => {
      const next = all.map((g) => ({ ...g, lines: [...g.lines] }));
      for (const line of lines) {
        const name = line.groupName?.trim() || null;
        let group = next.find((g) => g.name === name);
        if (!group) {
          group = { key: newKey(), name, lines: [] };
          next.push(group);
        }
        group.lines.push({ ...line, key: newKey() });
      }
      return next;
    });
  };

  // Steps.
  const editingStep = stepSheet !== null && stepSheet >= 0 ? steps[stepSheet] : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable onPress={cancel} hitSlop={10} accessibilityRole="button">
          <Text style={styles.cancel}>{t('common.cancel')}</Text>
        </Pressable>
        <Text style={styles.barTitle} accessibilityRole="header" numberOfLines={1}>
          {t('recipe.form.editTitle')}
        </Text>
        <Pressable
          onPress={save}
          disabled={!title.trim() || update.isPending}
          accessibilityRole="button"
          accessibilityState={{ disabled: !title.trim(), busy: update.isPending }}
          style={({ pressed }) => [styles.save, (pressed || update.isPending) && { opacity: 0.8 }, !title.trim() && { opacity: 0.5 }]}>
          <Text style={styles.saveText}>{update.isPending ? t('common.saving') : t('common.save')}</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
          <View style={styles.field}>
            <Text style={styles.label}>{t('recipe.form.title')}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={200}
              selectionColor={colors.action}
              accessibilityLabel={t('recipe.form.title')}
              style={[styles.input, !title.trim() && { borderColor: colors.action }]}
            />
          </View>

          <View style={styles.row}>
            <View style={[styles.field, { flex: 1 }]}>
              <Text style={styles.label}>{t('recipe.servings')}</Text>
              <View style={styles.stepper}>
                <Pressable onPress={() => setServings(Math.max(1, servings - 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('recipe.form.fewer')}>
                  <Minus size={16} color={colors.ink} strokeWidth={2.5} />
                </Pressable>
                <Text style={styles.stepperValue} accessibilityLiveRegion="polite">
                  {servings}
                </Text>
                <Pressable onPress={() => setServings(Math.min(50, servings + 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('recipe.form.more')}>
                  <Plus size={16} color={colors.ink} strokeWidth={2.5} />
                </Pressable>
              </View>
            </View>
            <MinutesField label={t('editor.prep')} value={prep} onChange={setPrep} />
            <MinutesField label={t('editor.cook')} value={cook} onChange={setCook} />
          </View>

          {/* What the dish is in a meal: a main gets a side or a starter on the menu, and those are never a meal alone. */}
          <View style={styles.field}>
            <View style={[styles.row, { gap: 8, alignItems: 'center' }]}>
              <Text style={styles.label}>{t('editor.course.label')}</Text>
              <View style={styles.newBadge}>
                <Text style={styles.newBadgeText}>{t('editor.course.new')}</Text>
              </View>
            </View>
            <Segmented<Course>
              label={t('editor.course.label')}
              value={course}
              onChange={(value) => value && setCourse(value)}
              outline
              options={COURSES.map((value) => ({ value, label: t(`editor.course.${value}`) }))}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t('editor.goodFor')}</Text>
            <View style={[styles.row, { gap: 8 }]}>
              {MEAL_TYPES.map((type) => (
                <Chip
                  key={type}
                  label={t(`recipe.meal.${type}`)}
                  on={mealTypes.includes(type)}
                  onPress={() => setMealTypes(mealTypes.includes(type) ? mealTypes.filter((m) => m !== type) : [...mealTypes, type])}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <SectionHead title={t('recipe.ingredients')} count={ingredientCount} onPaste={() => setPaste('ingredients')} />
            {groups.map((group) =>
              group.name === null && group.lines.length === 0 && groups.length > 1 ? null : (
                <View key={group.key} style={styles.card}>
                  {group.name !== null ? (
                    <Pressable onPress={() => setGroupSheet(group.key)} accessibilityRole="button" style={styles.groupHead}>
                      <Text style={styles.groupName} numberOfLines={1}>
                        {group.name.toUpperCase()}
                      </Text>
                      <Pencil size={13} color={colors.muted} strokeWidth={2.25} />
                    </Pressable>
                  ) : null}
                  <ReorderList
                    version={group.lines.map((l) => l.key).join()}
                    count={group.lines.length}
                    onMove={(from, to) => setGroup(group.key, (g) => ({ ...g, lines: move(g.lines, from, to) }))}>
                    {group.lines.map((line, index) => (
                      <ReorderRow key={line.key} index={index}>
                        <Deletable onDelete={() => setGroup(group.key, (g) => ({ ...g, lines: g.lines.filter((l) => l.key !== line.key) }))}>
                          <IngredientRow line={line} index={index} locale={i18n.language} onPress={() => setLineSheet({ group: group.key, index })} />
                        </Deletable>
                      </ReorderRow>
                    ))}
                  </ReorderList>
                  <AddRow label={t('editor.ingredient.add')} onPress={() => setLineSheet({ group: group.key, index: -1 })} />
                </View>
              ),
            )}
            <Pressable onPress={() => setGroupSheet('new')} accessibilityRole="button" style={styles.addGroup}>
              <ListPlus size={15} color={colors.ink} strokeWidth={2.25} />
              <Text style={styles.label}>{t('editor.group.add')}</Text>
            </Pressable>
          </View>

          <View style={{ gap: 10 }}>
            <SectionHead title={t('recipe.steps')} count={steps.length} onPaste={() => setPaste('steps')} />
            <View style={styles.card}>
              <ReorderList version={steps.map((s) => s.key).join()} count={steps.length} onMove={(from, to) => setSteps((all) => move(all, from, to))}>
                {steps.map((step, index) => (
                  <ReorderRow key={step.key} index={index}>
                    <Deletable onDelete={() => setSteps((all) => all.filter((s) => s.key !== step.key))}>
                      <StepRow step={step.text} index={index} onPress={() => setStepSheet(index)} />
                    </Deletable>
                  </ReorderRow>
                ))}
              </ReorderList>
              <AddRow label={t('editor.step.add')} onPress={() => setStepSheet(-1)} />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <IngredientSheet
        open={lineSheet !== null}
        line={editingLine}
        group={editing?.name ?? null}
        language={language}
        onSubmit={(line) => {
          if (!lineSheet) return;
          setGroup(lineSheet.group, (g) => {
            const lines = [...g.lines];
            if (lineSheet.index >= 0) lines[lineSheet.index] = { ...line, key: lines[lineSheet.index].key };
            else lines.push({ ...line, key: newKey() });
            return { ...g, lines };
          });
        }}
        onDelete={() => {
          if (!lineSheet) return;
          setGroup(lineSheet.group, (g) => ({ ...g, lines: g.lines.filter((_, i) => i !== lineSheet.index) }));
          setLineSheet(null);
        }}
        onClose={() => setLineSheet(null)}
      />
      <StepSheet
        open={stepSheet !== null}
        step={editingStep?.text ?? null}
        number={stepSheet !== null && stepSheet >= 0 ? stepSheet + 1 : steps.length + 1}
        previous={steps.at(-1)?.text ?? null}
        onSubmit={(text) => {
          if (stepSheet === null) return;
          setSteps((all) => (stepSheet >= 0 ? all.map((s, i) => (i === stepSheet ? { ...s, text } : s)) : [...all, { key: newKey(), text }]));
        }}
        onDelete={() => {
          setSteps((all) => all.filter((_, i) => i !== stepSheet));
          setStepSheet(null);
        }}
        onClose={() => setStepSheet(null)}
      />
      <PasteSheet
        open={paste !== null}
        kind={paste ?? 'ingredients'}
        count={(text) => (paste === 'steps' ? textToSteps(text).length : textToIngredients(text).length)}
        onAdd={(text) => (paste === 'steps' ? setSteps((all) => [...all, ...textToSteps(text).map((s) => ({ key: newKey(), text: s }))]) : addPasted(text))}
        onClose={() => setPaste(null)}
      />
      <GroupSheet
        open={groupSheet !== null}
        name={groupSheet && groupSheet !== 'new' ? (groups.find((g) => g.key === groupSheet)?.name ?? null) : null}
        onSubmit={(name) => {
          if (groupSheet === 'new') setGroups((all) => [...all, { key: newKey(), name, lines: [] }]);
          else if (groupSheet) setGroup(groupSheet, (g) => ({ ...g, name }));
        }}
        onRemove={() => {
          // Its lines join the ungrouped ones, at the end.
          setGroups((all) => {
            const removed = all.find((g) => g.key === groupSheet);
            if (!removed) return all;
            return all.flatMap((g) => (g.key === removed.key ? [] : g.name === null ? [{ ...g, lines: [...g.lines, ...removed.lines] }] : [g]));
          });
        }}
        onClose={() => setGroupSheet(null)}
      />
    </View>
  );
}

function MinutesField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={[styles.field, { flex: 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={(v) => onChange(v.replace(/[^0-9]/g, '').slice(0, 4))}
        keyboardType="number-pad"
        selectionColor={colors.action}
        accessibilityLabel={label}
        style={[styles.input, styles.number]}
      />
    </View>
  );
}

function SectionHead({ title, count, onPaste }: { title: string; count: number; onPaste: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.row, { alignItems: 'center' }]}>
      <View style={[styles.row, { flex: 1, gap: 6 }]}>
        <Text style={styles.label}>{title}</Text>
        {count > 0 ? <Text style={[styles.label, { color: colors.muted }]}>· {count}</Text> : null}
      </View>
      <Pressable onPress={onPaste} hitSlop={8} accessibilityRole="button" style={[styles.row, { gap: 5, alignItems: 'center' }]}>
        <ClipboardPaste size={14} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.label}>{t('editor.paste.action')}</Text>
      </Pressable>
    </View>
  );
}

/** Swipe a row left to show "Borrar". */
function Deletable({ onDelete, children }: { onDelete: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  const swipe = useRef<SwipeableMethods>(null);
  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.5}
      rightThreshold={40}
      overshootRight={false}
      renderRightActions={() => (
        <Pressable
          onPress={() => {
            swipe.current?.close();
            onDelete();
          }}
          accessibilityRole="button"
          style={styles.delete}>
          <Trash2 size={17} color={colors.onAction} strokeWidth={2.25} />
          <Text style={styles.deleteText}>{t('editor.delete')}</Text>
        </Pressable>
      )}>
      {children}
    </ReanimatedSwipeable>
  );
}

function IngredientRow({ line, index, locale, onPress }: { line: IngredientInput; index: number; locale: string; onPress: () => void }) {
  const { t } = useTranslation();
  // Lines typed in before the editor had parts: read them now, for showing.
  const parts = line.name ? null : parseLine(line.rawText);
  const amount = parts ? formatAmount(parts.quantity, shortUnit(parts.unit), locale) : formatAmount(line.quantity, shortUnit(line.unit), locale);
  const name = line.name ?? parts?.name ?? line.rawText;
  const prep = line.prep ?? parts?.prep ?? null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={line.rawText}
      accessibilityHint={t('editor.ingredient.edit')}
      style={({ pressed }) => [styles.line, pressed && { backgroundColor: colors.bg }]}>
      <Grip index={index} label={t('editor.drag', { item: name })} />
      <Text style={[styles.amount, !amount && { color: colors.muted }]} numberOfLines={1}>
        {amount ?? '—'}
      </Text>
      <Text style={styles.lineText} numberOfLines={2}>
        {name}
        {prep ? <Text style={styles.prep}>{`  ${prep}`}</Text> : null}
      </Text>
      {line.optional ? (
        <View style={styles.optional}>
          <Text style={styles.optionalText}>{t('editor.optional')}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function StepRow({ step, index, onPress }: { step: string; index: number; onPress: () => void }) {
  const { t } = useTranslation();
  const timer = findTimers(step)[0];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t('editor.step.title', { number: index + 1 })}: ${step}`}
      accessibilityHint={t('editor.step.edit')}
      style={({ pressed }) => [styles.step, pressed && { backgroundColor: colors.bg }]}>
      <Grip index={index} label={t('editor.drag', { item: t('editor.step.title', { number: index + 1 }) })} />
      <View style={styles.num}>
        <Text style={styles.numText}>{index + 1}</Text>
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={styles.stepText}>{step}</Text>
        {timer ? (
          <View style={styles.timer}>
            <Timer size={12} color={colors.ink} strokeWidth={2.25} />
            <Text style={styles.timerText}>{formatDuration(timer.seconds)}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function AddRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.add, pressed && { backgroundColor: colors.bg }]}>
      <Plus size={16} color={colors.action} strokeWidth={2.5} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

type Course = NonNullable<Recipe['course']>;
const COURSES: Course[] = ['complete', 'main', 'side', 'starter'];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: 1.5, borderBottomColor: colors.line },
  cancel: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.muted },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  save: { height: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.action, borderWidth: 1.5, borderColor: colors.ink },
  saveText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.onAction },
  scroll: { gap: 18, paddingTop: 18, paddingHorizontal: 20 },
  row: { flexDirection: 'row', gap: 12 },
  field: { gap: 6 },
  label: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  newBadge: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6, backgroundColor: colors.yolk },
  newBadgeText: { fontFamily: fonts.uiBold, fontSize: 10, lineHeight: 15, letterSpacing: 1, color: colors.ink, textTransform: 'uppercase' },
  input: {
    minHeight: 46,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    fontFamily: fonts.uiMedium,
    fontSize: 15,
    color: colors.ink,
  },
  number: { fontSize: 16, paddingHorizontal: 12 },
  stepper: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 14 },
  stepperValue: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  card: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, overflow: 'hidden' },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingRight: 12, paddingBottom: 8, paddingLeft: 14, backgroundColor: colors.sunk },
  groupName: { flex: 1, fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.4, color: colors.ink },
  line: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 8, paddingRight: 12, paddingVertical: 6, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  amount: { width: 74, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  lineText: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  prep: { fontFamily: fonts.uiMedium, fontSize: 13, color: colors.muted },
  optional: { paddingVertical: 1, paddingHorizontal: 6, borderRadius: 6, backgroundColor: colors.sunk },
  optionalText: { fontFamily: fonts.uiBold, fontSize: 10, lineHeight: 14, color: colors.ink },
  delete: { width: 80, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: colors.action },
  deleteText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.onAction },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 12, paddingRight: 12, paddingBottom: 12, paddingLeft: 8, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.onAction },
  stepText: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.ink },
  timer: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingVertical: 2, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.sunk },
  timerText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.ink },
  add: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  addText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.action },
  addGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2, paddingHorizontal: 4 },
});
