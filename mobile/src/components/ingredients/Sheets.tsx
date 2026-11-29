import { ArrowUp, Check, Plus, Search, Undo2, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  type FoodCorrection,
  type FoodDetail,
  foodName,
  type IngredientDetail,
  ingredientName,
  type SubstituteChoice,
  useChooseSubstitutes,
  useCorrectFood,
  useFoodSearch,
  useRepointIngredient,
} from '@/api/ingredients';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { ALLERGENS } from '@/lib/filters';
import { capitalize } from '@/lib/shopping';
import { useDebounced } from '@/lib/useDebounced';
import { colors, fonts, text } from '@/theme';

type Violations = { violations?: { propertyPath: string }[] } | null;

/** "¿Es otro alimento?": search the shared foods and pick the right one, or go back to its own. */
export function RepointSheet({ open, ingredient, onClose }: { open: boolean; ingredient: IngredientDetail; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const repoint = useRepointIngredient(ingredient.id!);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query);
  const foods = useFoodSearch(debounced);
  const current = ingredient.food?.id ?? null;
  const pick = (id: string) => repoint.mutate(id, { onSuccess: onClose });

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>{t('ingredients.repoint.title')}</Text>
        <Text style={text.lead}>{t('ingredients.repoint.hint')}</Text>
      </View>
      {ingredient.keyFoodId ? (
        <Button
          label={t('ingredients.repoint.back', { key: ingredientName(ingredient, i18n.language) })}
          icon={Undo2}
          tone="secondary"
          busy={repoint.isPending}
          onPress={() => pick(ingredient.keyFoodId!)}
        />
      ) : null}
      <SearchField value={query} onChange={setQuery} placeholder={t('ingredients.repoint.search')} />
      {debounced.trim().length >= 2 && foods.data?.length === 0 ? <Text style={text.lead}>{t('ingredients.repoint.none')}</Text> : null}
      {foods.data?.length ? (
        <View style={styles.list}>
          {foods.data.map((food, i) => {
            const on = food.id === current;
            return (
              <Pressable
                key={food.id}
                disabled={repoint.isPending || on}
                onPress={() => pick(food.id!)}
                style={({ pressed }) => [styles.option, i > 0 && styles.divider, pressed && { backgroundColor: colors.sunk }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{capitalize(foodName(food, i18n.language), i18n.language)}</Text>
                  <Text style={styles.small}>
                    {food.key}
                    {food.kcal != null ? ` · ${t('ingredients.kcal', { kcal: Math.round(food.kcal) })}` : ''}
                  </Text>
                </View>
                {on ? <Check size={18} color={colors.action} strokeWidth={2.5} /> : repoint.isPending && repoint.variables === food.id ? <ActivityIndicator color={colors.muted} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {repoint.isError ? <Text style={styles.error}>{t('ingredients.repoint.error')}</Text> : null}
    </Sheet>
  );
}

const FIGURES = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'saturatedFat', 'fiber', 'salt'] as const;
type Figure = (typeof FIGURES)[number];
/** Millilitres in a tablespoon: the weight of one says the density. */
const TABLESPOON_ML = 15;

/** "Corregir": the food's figures by hand. Foods are shared: the fix applies to every recipe with it. */
export function CorrectSheet({ food, onClose }: { food: FoodDetail; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const correct = useCorrectFood(food.id!);
  const write = (value: number | null | undefined, digits = 2) =>
    value == null ? '' : new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits, useGrouping: false }).format(value);
  const [figures, setFigures] = useState<Record<Figure, string>>(() => Object.fromEntries(FIGURES.map((f) => [f, write(food[f])])) as Record<Figure, string>);
  const [allergens, setAllergens] = useState<string[]>(food.allergens ?? []);
  const [spice, setSpice] = useState(food.spice ?? 0);
  const [piece, setPiece] = useState(write(food.gramsPerPiece, 0));
  const [spoon, setSpoon] = useState(write(food.density == null ? null : food.density * TABLESPOON_ML, 1));
  const parse = (value: string): number | null => {
    const n = Number.parseFloat(value.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };
  const invalid = new Set((correct.error as Violations)?.violations?.map((v) => v.propertyPath.replace(/\[\d+\]$/, '')) ?? []);

  const save = () => {
    const spoonGrams = parse(spoon);
    const body = {
      ...(Object.fromEntries(FIGURES.map((f) => [f, parse(figures[f]) ?? 0])) as Record<Figure, number>),
      allergens: allergens as FoodCorrection['allergens'],
      spice,
      gramsPerPiece: parse(piece),
      density: spoonGrams == null ? null : spoonGrams / TABLESPOON_ML,
    } as FoodCorrection;
    correct.mutate(body, { onSuccess: onClose });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      label={t('common.close')}
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button label={t('common.cancel')} tone="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('common.save')} busy={correct.isPending} onPress={save} style={{ flex: 1 }} />
        </View>
      }>
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>{t('ingredients.correct.title')}</Text>
        <Text style={text.lead}>{t('ingredients.correct.hint')}</Text>
      </View>
      <View style={{ gap: 8 }}>
        {FIGURES.map((f) => (
          <NumberRow
            key={f}
            label={f === 'kcal' ? t('ingredients.correct.kcal') : t(`recipe.nutrition.${f}`)}
            value={figures[f]}
            onChange={(v) => setFigures({ ...figures, [f]: v })}
            unit={f === 'kcal' ? 'kcal' : 'g'}
            invalid={invalid.has(f)}
            sub={f === 'sugar' || f === 'saturatedFat'}
          />
        ))}
      </View>
      <View style={{ gap: 10 }}>
        <Text style={text.label}>{t('recipe.allergens')}</Text>
        <View style={styles.wrap}>
          {ALLERGENS.map((a) => (
            <Chip
              key={a}
              label={capitalize(t(`recipe.allergen.${a}`), i18n.language)}
              on={allergens.includes(a)}
              onPress={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])}
            />
          ))}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <Text style={text.label}>{t('ingredients.correct.spice')}</Text>
        <View style={styles.wrap}>
          {[0, 1, 2].map((s) => (
            <Chip key={s} label={t(`ingredients.correct.spice_${s}`)} on={spice === s} onPress={() => setSpice(s)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <NumberRow label={t('ingredients.correct.piece')} value={piece} onChange={setPiece} unit="g" invalid={invalid.has('gramsPerPiece')} />
        <NumberRow label={t('ingredients.correct.spoon')} value={spoon} onChange={setSpoon} unit="g" invalid={invalid.has('density')} />
        <Text style={styles.small}>{t('ingredients.correct.weightsHint')}</Text>
      </View>
      {correct.isError ? <Text style={styles.error}>{invalid.size ? t('ingredients.correct.invalid') : t('ingredients.correct.error')}</Text> : null}
    </Sheet>
  );
}

function NumberRow({ label, value, onChange, unit, invalid, sub }: { label: string; value: string; onChange: (value: string) => void; unit: string; invalid?: boolean; sub?: boolean }) {
  return (
    <View style={styles.numberRow}>
      <Text style={[styles.optionTitle, { flex: 1, fontFamily: fonts.uiMedium }, sub && { paddingLeft: 14, fontSize: 14, color: colors.muted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        style={[styles.number, invalid && { borderColor: colors.action }]}
        accessibilityLabel={label}
        selectTextOnFocus
      />
      <Text style={[styles.small, { width: 34 }]}>{unit}</Text>
    </View>
  );
}

/** Up to three substitutes, best first: what a recipe and the shopping list offer when the food is missing. */
const MAX_SUBSTITUTES = 3;

type Draft = { key: string | null; name: { es: string; en: string }; ratio: string; note: string; original: { es: string; en: string } | null };

/** "Si no hay · Cambiar": choose the substitutes by hand, from the shared foods or typed; how much of each, and a note. */
export function SubstitutesSheet({ food, onClose }: { food: FoodDetail; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  const choose = useChooseSubstitutes(food.id!);
  const decimal = (value: number) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2, useGrouping: false }).format(value);
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    (food.substitutes ?? []).map((s) => ({ key: s.key, name: s.name, ratio: decimal(s.ratio), note: s.note?.[lang] ?? '', original: s.note ?? null })),
  );
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query);
  const foods = useFoodSearch(debounced);
  const invalid = new Set((choose.error as Violations)?.violations?.map((v) => v.propertyPath) ?? []);
  const update = (i: number, change: Partial<Draft>) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...change } : d)));
  const add = (draft: Draft) => {
    setDrafts([...drafts, draft]);
    setAdding(false);
    setQuery('');
  };
  const taken = new Set([food.key, ...drafts.map((d) => d.key)]);
  const typed = query.trim();

  const save = () => {
    const body: SubstituteChoice[] = drafts.map((d) => {
      const note = d.note.trim();
      // The note as it was keeps both languages; changed, it's shown in both until someone translates it.
      const kept = d.original && note === d.original[lang];
      return {
        key: d.key,
        nameEs: d.name.es,
        nameEn: d.name.en,
        ratio: Number.parseFloat(d.ratio.replace(',', '.')) || 1,
        noteEs: kept ? d.original!.es : note || null,
        noteEn: kept ? d.original!.en : note || null,
      };
    });
    choose.mutate(body, { onSuccess: onClose });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      label={t('common.close')}
      footer={
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button label={t('common.cancel')} tone="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('common.save')} busy={choose.isPending} onPress={save} style={{ flex: 1 }} />
        </View>
      }>
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>{t('ingredients.v3.ifNone')}</Text>
        <Text style={text.lead}>{t('ingredients.substitutes.hint')}</Text>
      </View>
      {drafts.length === 0 ? <Text style={text.lead}>{t('ingredients.substitutes.none')}</Text> : null}
      {drafts.map((d, i) => (
        <View key={d.key ?? `typed-${d.name.es}`} style={[styles.draft, invalid.has(`substitutes[${i}].key`) && { borderColor: colors.action }]}>
          <View style={styles.draftHead}>
            <Text style={[styles.optionTitle, { flex: 1 }]} numberOfLines={1}>
              {capitalize(d.name[lang], i18n.language)}
            </Text>
            {i > 0 ? (
              <Pressable
                hitSlop={6}
                onPress={() => setDrafts([...drafts.slice(0, i - 1), d, drafts[i - 1]!, ...drafts.slice(i + 1)])}
                accessibilityRole="button"
                accessibilityLabel={t('ingredients.substitutes.up')}>
                <ArrowUp size={18} color={colors.ink} strokeWidth={2.25} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={6} onPress={() => setDrafts(drafts.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={t('ingredients.substitutes.remove', { name: d.name[lang] })}>
              <X size={18} color={colors.muted} strokeWidth={2.25} />
            </Pressable>
          </View>
          <NumberRow label={t('ingredients.substitutes.ratio')} value={d.ratio} onChange={(ratio) => update(i, { ratio })} unit="×" invalid={invalid.has(`substitutes[${i}].ratio`)} />
          <TextInput
            value={d.note}
            onChangeText={(note) => update(i, { note })}
            maxLength={120}
            multiline
            placeholder={t('ingredients.substitutes.note')}
            placeholderTextColor={colors.muted}
            style={styles.note}
            accessibilityLabel={t('ingredients.substitutes.note')}
          />
        </View>
      ))}
      {drafts.length < MAX_SUBSTITUTES ? (
        adding ? (
          <View style={{ gap: 10 }}>
            <SearchField value={query} onChange={setQuery} placeholder={t('ingredients.substitutes.search')} autoFocus />
            {typed.length >= 2 ? (
              <View style={styles.list}>
                {(foods.data ?? [])
                  .filter((f) => !taken.has(f.key!))
                  .slice(0, 6)
                  .map((f, i) => (
                    <Pressable
                      key={f.id}
                      onPress={() => add({ key: f.key!, name: { es: foodName({ ...f, nameEn: null }, 'es'), en: foodName({ ...f, nameEs: null }, 'en') }, ratio: decimal(1), note: '', original: null })}
                      style={({ pressed }) => [styles.option, i > 0 && styles.divider, pressed && { backgroundColor: colors.sunk }]}
                      accessibilityRole="button">
                      <View style={{ flex: 1 }}>
                        <Text style={styles.optionTitle}>{capitalize(foodName(f, i18n.language), i18n.language)}</Text>
                        <Text style={styles.small}>{f.key}</Text>
                      </View>
                    </Pressable>
                  ))}
                <Pressable
                  onPress={() => add({ key: null, name: { es: typed, en: typed }, ratio: decimal(1), note: '', original: null })}
                  style={({ pressed }) => [styles.option, styles.divider, pressed && { backgroundColor: colors.sunk }]}
                  accessibilityRole="button">
                  <Text style={styles.optionTitle}>{t('ingredients.substitutes.typed', { name: typed })}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : (
          <Button label={t('ingredients.substitutes.add')} icon={Plus} tone="secondary" onPress={() => setAdding(true)} />
        )
      ) : null}
      {choose.isError ? <Text style={styles.error}>{invalid.size ? t('ingredients.substitutes.invalid') : t('ingredients.substitutes.saveError')}</Text> : null}
    </Sheet>
  );
}

function SearchField({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (value: string) => void; placeholder: string; autoFocus?: boolean }) {
  return (
    <View style={styles.search}>
      <Search size={19} color={colors.muted} strokeWidth={2.25} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoFocus={autoFocus}
        returnKeyType="search"
        style={styles.searchInput}
        accessibilityLabel={placeholder}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  small: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  error: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.action },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  searchInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  list: { borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  optionTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  number: { width: 96, height: 42, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, textAlign: 'right', fontFamily: fonts.uiBold, fontSize: 15, color: colors.ink },
  draft: { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  note: { minHeight: 42, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.bg, fontFamily: fonts.uiMedium, fontSize: 14, color: colors.ink },
});
