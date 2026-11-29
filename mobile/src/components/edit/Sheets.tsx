import { Plus, Timer, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Switch, Text, TextInput, type TextInputInstance, View } from 'react-native';

import { type FoodChoice, useFoodSearch } from '@/api/ingredients';
import type { IngredientInput } from '@/api/library';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { findTimers, formatDuration } from '@/lib/cook';
import { formatAmount, parseLine } from '@/lib/ingredientLine';
import { useDebounced } from '@/lib/useDebounced';
import { colors, fonts, text } from '@/theme';

/** The sheet's title row: "Añadir ingrediente  en Para el sofrito          Hecho". */
function Head({ title, detail, onDone }: { title: string; detail?: string | null; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.head}>
      <View style={styles.headTitle}>
        <Text style={styles.title}>{title}</Text>
        {detail ? (
          <Text style={styles.detail} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button">
        <Text style={styles.done}>{t('editor.done')}</Text>
      </Pressable>
    </View>
  );
}

function foodName(food: FoodChoice, language: string): string {
  return (language === 'en' ? food.nameEn || food.nameEs : food.nameEs || food.nameEn) || food.key || '';
}

function same(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/(es|s)$/, '').trim();
  return norm(a) === norm(b);
}

/**
 * "v3 · Receta · añadir ingrediente (sheet)": the line as you'd say it, read into its parts as you
 * type, and which food it is (for the shopping list and the nutrition). "siguiente" on the keyboard
 * or "Añadir y seguir" adds it and clears the field for the next one. Editing a line: the same,
 * with "Borrar" in place of "Añadir y seguir".
 */
export function IngredientSheet({
  open,
  line,
  group,
  language,
  onSubmit,
  onDelete,
  onClose,
}: {
  open: boolean;
  /** The line being edited; null to add new ones. */
  line: IngredientInput | null;
  group: string | null;
  language: string;
  onSubmit: (line: IngredientInput) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const input = useRef<TextInputInstance>(null);
  const [value, setValue] = useState('');
  const [optional, setOptional] = useState(false);
  // The food picked under "¿Es…?": undefined until someone taps one (then it's theirs to keep).
  const [picked, setPicked] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    setValue(line?.rawText ?? '');
    setOptional(line?.optional ?? false);
    setPicked(line?.canonicalKey ? line.canonicalKey : undefined);
  }, [open, line]);

  const parts = useMemo(() => parseLine(value), [value]);
  const name = useDebounced(parts.name, 250);
  const search = useFoodSearch(open ? name : '');
  const foods = (search.data ?? []).slice(0, 3);
  // Until someone picks: the food named exactly as the line ("ajo"), if there's one.
  const guess = foods.find((f) => same(foodName(f, language), name) || same(f.key ?? '', name))?.key ?? null;
  const food = picked !== undefined ? picked : guess;
  // A food picked earlier that this search doesn't return still shows, first.
  const shown = picked && !foods.some((f) => f.key === picked) ? [{ key: picked } as FoodChoice, ...foods.slice(0, 2)] : foods;

  const build = (): IngredientInput | null => {
    const raw = value.trim().slice(0, 255);
    if (!raw) return null;
    const isOptional = optional || parts.optional;
    if (line && line.rawText === raw) return { ...line, optional: isOptional, canonicalKey: food ?? line.canonicalKey ?? null };
    return {
      rawText: raw,
      quantity: parts.quantity,
      unit: parts.unit,
      name: parts.name || null,
      prep: parts.prep,
      optional: isOptional,
      canonicalKey: food ?? null,
      // Weighed again on save.
      grams: null,
      gramsSource: null,
      groupName: group,
    };
  };

  const submit = (keepGoing: boolean) => {
    const next = build();
    if (next) onSubmit(next);
    if (keepGoing && next && !line) {
      setValue('');
      setOptional(false);
      setPicked(undefined);
      // Android's "next" key moves the focus away: bring it back for the next one.
      setTimeout(() => input.current?.focus(), 60);
    } else onClose();
  };

  const empty = '—';
  return (
    <Sheet open={open} onClose={() => submit(false)} label={t('editor.done')}>
      <Head
        title={line ? t('editor.ingredient.edit') : t('editor.ingredient.add')}
        detail={group ? t('editor.ingredient.inGroup', { group }) : null}
        onDone={() => submit(false)}
      />
      <View style={styles.field}>
        <TextInput
          ref={input}
          autoFocus
          value={value}
          onChangeText={setValue}
          placeholder={t('editor.ingredient.placeholder')}
          placeholderTextColor={colors.muted}
          selectionColor={colors.action}
          returnKeyType={line ? 'done' : 'next'}
          submitBehavior={line ? 'blurAndSubmit' : 'submit'}
          onSubmitEditing={() => submit(!line)}
          accessibilityLabel={t('editor.ingredient.add')}
          style={styles.input}
        />
      </View>
      {value.trim() ? (
        <View style={styles.parts} accessible accessibilityLabel={[parts.quantity, parts.unit, parts.name, parts.prep].filter(Boolean).join(', ')}>
          <Part label={t('editor.ingredient.quantity')} value={formatAmount(parts.quantity, null, i18n.language) ?? empty} />
          <Part label={t('editor.ingredient.unit')} value={parts.unit ?? empty} grow />
          <Part label={t('editor.ingredient.name')} value={parts.name || empty} grow />
          <Part label={t('editor.ingredient.prep')} value={parts.prep ?? empty} grow />
        </View>
      ) : null}
      {shown.length > 0 && parts.name ? (
        <View style={styles.foods}>
          <Text style={styles.isIt}>{t('editor.ingredient.isIt')}</Text>
          {shown.map((f) => {
            const on = f.key === food;
            return (
              <Pressable
                key={f.key}
                onPress={() => setPicked(on ? null : f.key!)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.food, on && styles.foodOn]}>
                <Text style={[styles.foodText, on && { color: colors.onAction }]} numberOfLines={1}>
                  {f.nameEs || f.nameEn ? foodName(f, language) : (line?.name ?? f.key)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.bottom}>
        <View style={styles.optional}>
          <Switch
            value={optional || parts.optional}
            onValueChange={setOptional}
            trackColor={{ false: colors.line, true: colors.action }}
            thumbColor={colors.surface}
            accessibilityLabel={t('editor.ingredient.optional')}
          />
          <Text style={styles.optionalText}>{t('editor.ingredient.optional')}</Text>
        </View>
        {line ? (
          <SmallButton label={t('editor.delete')} icon={Trash2} tone="secondary" onPress={onDelete} />
        ) : (
          <SmallButton label={t('editor.addNext')} icon={Plus} onPress={() => submit(true)} disabled={!value.trim()} />
        )}
      </View>
    </Sheet>
  );
}

function Part({ label, value, grow }: { label: string; value: string; grow?: boolean }) {
  return (
    <View style={[styles.part, grow && { flex: 1 }]}>
      <Text style={styles.partLabel} numberOfLines={1}>
        {label.toUpperCase()}
      </Text>
      <Text style={styles.partValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function SmallButton({
  label,
  icon: Icon,
  onPress,
  tone = 'primary',
  disabled,
}: {
  label: string;
  icon: typeof Plus;
  onPress: () => void;
  tone?: 'primary' | 'secondary';
  disabled?: boolean;
}) {
  const fg = tone === 'primary' ? colors.onAction : colors.action;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.small,
        tone === 'primary' ? { backgroundColor: colors.action } : { backgroundColor: colors.surface, borderColor: colors.line },
        (pressed || disabled) && { opacity: disabled ? 0.5 : 0.8 },
      ]}>
      <Icon size={15} color={fg} strokeWidth={2.5} />
      <Text style={[styles.smallText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * "v3 · Receta · añadir paso (sheet)": one paragraph per step; a time it mentions becomes a timer
 * in cook mode, shown here as it's typed. "siguiente" adds it and starts the next.
 */
export function StepSheet({
  open,
  step,
  number,
  previous,
  onSubmit,
  onDelete,
  onClose,
}: {
  open: boolean;
  /** The step being edited; null to add new ones. */
  step: string | null;
  /** The number it has (or will have). */
  number: number;
  /** The step it goes after, when adding. */
  previous: string | null;
  onSubmit: (text: string) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const input = useRef<TextInputInstance>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    if (open) setValue(step ?? '');
  }, [open, step]);
  const timer = findTimers(value)[0];

  const submit = (keepGoing: boolean) => {
    const next = value.replace(/\s+/g, ' ').trim();
    if (next) onSubmit(next);
    if (keepGoing && next && step === null) {
      setValue('');
      // Android's "next" key moves the focus away: bring it back for the next one.
      setTimeout(() => input.current?.focus(), 60);
    } else onClose();
  };
  const after = previous ? (previous.length > 24 ? `${previous.slice(0, 22).trim()}…` : previous) : null;

  return (
    <Sheet open={open} onClose={() => submit(false)} label={t('editor.done')}>
      <Head
        title={t('editor.step.title', { number })}
        detail={step === null && after ? t('editor.step.after', { step: after }) : null}
        onDone={() => submit(false)}
      />
      <View style={[styles.field, styles.stepField]}>
        <TextInput
          ref={input}
          autoFocus
          multiline
          value={value}
          onChangeText={setValue}
          placeholder={t('editor.step.placeholder')}
          placeholderTextColor={colors.muted}
          selectionColor={colors.action}
          returnKeyType={step === null ? 'next' : 'done'}
          submitBehavior={step === null ? 'submit' : 'blurAndSubmit'}
          onSubmitEditing={() => submit(step === null)}
          accessibilityLabel={t('editor.step.title', { number })}
          style={[styles.input, styles.stepInput]}
        />
        {timer ? (
          <View style={styles.timer}>
            <Timer size={13} color={colors.action} strokeWidth={2.5} />
            <Text style={styles.timerText}>{t('editor.step.timer', { time: formatDuration(timer.seconds) })}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.bottom}>
        {step === null ? <Text style={styles.hint}>{t('editor.step.hint')}</Text> : <View />}
        {step === null ? (
          <SmallButton label={t('editor.addNext')} icon={Plus} onPress={() => submit(true)} disabled={!value.trim()} />
        ) : (
          <SmallButton label={t('editor.delete')} icon={Trash2} tone="secondary" onPress={onDelete} />
        )}
      </View>
    </Sheet>
  );
}

/** "Pegar varios": a list copied from somewhere else, one per line. */
export function PasteSheet({
  open,
  kind,
  count,
  onAdd,
  onClose,
}: {
  open: boolean;
  kind: 'ingredients' | 'steps';
  /** How many lines the text gives. */
  count: (text: string) => number;
  onAdd: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  useEffect(() => {
    if (open) setValue('');
  }, [open]);
  const n = count(value);
  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Head title={t(`editor.paste.${kind}`)} onDone={onClose} />
      <Text style={text.lead}>{t(`editor.paste.${kind}Hint`)}</Text>
      <View style={[styles.field, styles.pasteField]}>
        <TextInput
          autoFocus
          multiline
          value={value}
          onChangeText={setValue}
          placeholder={t(`editor.paste.${kind}Placeholder`)}
          placeholderTextColor={colors.muted}
          selectionColor={colors.action}
          textAlignVertical="top"
          accessibilityLabel={t(`editor.paste.${kind}`)}
          style={[styles.input, styles.pasteInput]}
        />
      </View>
      <Button
        label={t('editor.paste.add', { count: n })}
        icon={Plus}
        disabled={n === 0}
        onPress={() => {
          onAdd(value);
          onClose();
        }}
      />
    </Sheet>
  );
}

/** Names a group of ingredients ("Para la salsa"), or takes it away (its lines stay, ungrouped). */
export function GroupSheet({
  open,
  name,
  onSubmit,
  onRemove,
  onClose,
}: {
  open: boolean;
  /** The group's name; null for a new group. */
  name: string | null;
  onSubmit: (name: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  useEffect(() => {
    if (open) setValue(name ?? '');
  }, [open, name]);
  const submit = () => {
    const next = value.trim().replace(/:$/, '').slice(0, 100);
    if (next) onSubmit(next);
    onClose();
  };
  return (
    <Sheet open={open} onClose={submit} label={t('editor.done')}>
      <Head title={name === null ? t('editor.group.new') : t('editor.group.edit')} onDone={submit} />
      <View style={styles.field}>
        <TextInput
          autoFocus
          value={value}
          onChangeText={setValue}
          placeholder={t('editor.group.placeholder')}
          placeholderTextColor={colors.muted}
          selectionColor={colors.action}
          returnKeyType="done"
          onSubmitEditing={submit}
          accessibilityLabel={t('editor.group.edit')}
          style={styles.input}
        />
      </View>
      {name !== null ? (
        <View style={styles.bottom}>
          <Text style={[styles.hint, { flex: 1 }]}>{t('editor.group.removeHint')}</Text>
          <SmallButton
            label={t('editor.group.remove')}
            icon={Trash2}
            tone="secondary"
            onPress={() => {
              onRemove();
              onClose();
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: -4 },
  headTitle: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  title: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 24, color: colors.ink },
  detail: { flexShrink: 1, fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  done: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.action },
  field: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 6,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 16,
  },
  input: { flex: 1, minHeight: 48, fontFamily: fonts.uiMedium, fontSize: 17, color: colors.ink, padding: 0 },
  stepField: { flexDirection: 'column', alignItems: 'stretch', paddingTop: 12, paddingRight: 12, paddingBottom: 10 },
  stepInput: { fontSize: 16, lineHeight: 23, minHeight: 70, textAlignVertical: 'top' },
  pasteField: { alignItems: 'stretch', paddingVertical: 10, paddingRight: 12 },
  pasteInput: { fontSize: 15, lineHeight: 22, minHeight: 160, maxHeight: 260 },
  parts: { flexDirection: 'row', gap: 6 },
  part: { gap: 1, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.tint, minWidth: 0 },
  partLabel: { fontFamily: fonts.uiBold, fontSize: 9, lineHeight: 13, letterSpacing: 0.8, color: colors.action },
  partValue: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  foods: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  isIt: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  food: { height: 30, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 15, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, maxWidth: 160 },
  foodOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  foodText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.ink },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  optional: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionalText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  small: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1.5, borderColor: colors.ink },
  smallText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20 },
  timer: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingVertical: 4, paddingHorizontal: 9, borderRadius: 10, backgroundColor: colors.tint },
  timerText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.action },
  hint: { flexShrink: 1, fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
});
