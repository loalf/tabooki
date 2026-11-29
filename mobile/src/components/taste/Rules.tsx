import { Bean, Beef, Flame, Leaf, Lightbulb, type LucideIcon, Minus, Moon, Pencil, Plus, ShieldAlert, Sparkles, Sun, ThumbsDown, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Diet, TasteImpact, TasteRules, TasteSuggestion } from '@/api/taste';
import { useSuggestionChoice, useTasteSuggestions } from '@/api/taste';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { HEAVINESS } from '@/lib/facts';
import { type RuleLine, ruleLines } from '@/lib/taste';
import { colors, fonts, text } from '@/theme';

const ICON: Record<RuleLine['kind'], LucideIcon> = {
  diet: Leaf,
  group: ThumbsDown,
  allergen: ThumbsDown,
  ingredient: ThumbsDown,
  weekly: Beef,
  lunch: Sun,
  dinner: Moon,
  prefer: Bean,
  spice: Flame,
};

/**
 * "Las reglas": a card with every rule, its icon and what it leaves out. Each ends in a pencil
 * (opens it to change or remove) or, on the review screen, an × that takes it away at once.
 */
export function RuleCard({
  rules,
  impact,
  onEdit,
  onRemove,
}: {
  rules: TasteRules;
  impact: TasteImpact | null | undefined;
  onEdit?: (line: RuleLine) => void;
  onRemove?: (line: RuleLine) => void;
}) {
  const { t, i18n } = useTranslation();
  const lines = ruleLines(rules, impact, t, i18n.language);
  if (!lines.length) return <Text style={text.lead}>{t('taste.noRules')}</Text>;
  return (
    <View style={styles.card}>
      {lines.map((line, i) => {
        const Icon = line.firm ? ShieldAlert : ICON[line.kind];
        const action = onRemove ? () => onRemove(line) : onEdit ? () => onEdit(line) : undefined;
        return (
          <Pressable
            key={line.id}
            onPress={action}
            disabled={!action}
            style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && { backgroundColor: colors.sunk }]}
            accessibilityRole="button"
            accessibilityLabel={[line.text, line.detail, onRemove ? t('taste.review.remove') : t('taste.v3.edit')].filter(Boolean).join(', ')}>
            <Icon size={20} color={line.firm ? colors.action : colors.ink} strokeWidth={2} style={{ marginTop: 1 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.ruleText}>{line.text}</Text>
              {line.detail ? <Text style={[styles.ruleDetail, line.firm && { color: colors.action, fontFamily: fonts.uiBold }]}>{line.detail}</Text> : null}
            </View>
            {onRemove ? <X size={19} color={colors.muted} strokeWidth={2.25} /> : onEdit ? <Pencil size={18} color={colors.muted} strokeWidth={2} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** "✨ LO QUE ENTENDIMOS": the rules in a few sentences, and who changed them last. */
export function Summary({ summary, footer, eyebrow = true }: { summary: string; footer?: string | null; eyebrow?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={styles.summary}>
      {eyebrow ? (
        <View style={styles.eyebrowRow}>
          <Sparkles size={15} color={colors.action} strokeWidth={2.25} />
          <Text style={styles.eyebrow}>{t('taste.v3.understood')}</Text>
        </View>
      ) : null}
      <Text style={styles.summaryText}>{summary}</Text>
      {footer ? <Text style={styles.summaryFooter}>{footer}</Text> : null}
    </View>
  );
}

/**
 * What the household's swaps say it could add: "Habéis cambiado 2 platos con setas. ¿Añadimos
 * «Mejor sin setas»?". Taking one changes the likings; "No, gracias" hides it for good.
 */
export function Suggestions() {
  const { data: suggestions = [] } = useTasteSuggestions();
  const choice = useSuggestionChoice();
  const { t } = useTranslation();
  if (!suggestions.length) return null;
  return (
    <>
      {suggestions.map((suggestion) => (
        <View key={suggestion.key} style={styles.suggestion}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Lightbulb size={18} color={colors.action} strokeWidth={2.25} style={{ marginTop: 2 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <SuggestionText suggestion={suggestion} />
              {suggestion.examples?.length ? <Text style={styles.ruleDetail}>{t('taste.suggest.examples', { dishes: suggestion.examples.join(', ') })}</Text> : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <SmallButton label={t('taste.suggest.yes')} primary disabled={choice.isPending} onPress={() => choice.mutate({ key: suggestion.key, accept: true })} />
            <SmallButton label={t('taste.suggest.no')} disabled={choice.isPending} onPress={() => choice.mutate({ key: suggestion.key, accept: false })} />
          </View>
        </View>
      ))}
    </>
  );
}

function SuggestionText({ suggestion }: { suggestion: TasteSuggestion }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  const count = suggestion.count ?? 0;
  const said = (() => {
    switch (suggestion.kind) {
      case 'excludeGroup':
        return t('taste.suggest.exclude', { count, what: t(`recipe.facts.group.${suggestion.group}`) });
      case 'excludeIngredient':
        return t('taste.suggest.exclude', { count, what: suggestion.name?.[lang] ?? '' });
      case 'mealHeaviness':
        return t(`taste.suggest.heaviness.${suggestion.heaviness}`, { count, meal: t(`meal.${suggestion.slot}`).toLowerCase() });
      default:
        return t('taste.suggest.note', { count, note: suggestion.note?.[lang] ?? '' });
    }
  })();
  return <Text style={styles.suggestionText}>{said}</Text>;
}

function SmallButton({ label, primary = false, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.small, primary ? styles.smallPrimary : styles.smallSecondary, (pressed || disabled) && { opacity: 0.7 }]}
      accessibilityRole="button">
      <Text style={[styles.smallText, primary && { color: colors.onAction }]}>{label}</Text>
    </Pressable>
  );
}

/** "TAMBIÉN «Nada laborioso entre semana»": what the menu keeps in mind without a rule; tap to change. */
export function NotesCard({ notes, impact, onPress }: { notes: string; impact: TasteImpact | null | undefined; onPress?: () => void }) {
  const { t } = useTranslation();
  const judged = impact?.notesPending
    ? t('taste.notesPending', { count: impact.notesPending })
    : impact?.notesGood != null && impact.notesPoor != null
      ? t('taste.notesJudged', { good: impact.notesGood, poor: impact.notesPoor })
      : null;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.notes, pressed && { backgroundColor: colors.sunk }]} accessibilityRole={onPress ? 'button' : undefined}>
      <Text style={styles.eyebrow}>{t('taste.v3.also')}</Text>
      <Text style={styles.notesText}>«{notes.trim().replace(/\.$/, '')}»</Text>
      {judged ? <Text style={styles.ruleDetail}>{judged}</Text> : null}
    </Pressable>
  );
}

/** A rule opened from its pencil: what can be changed short of removing it, and "Quitar esta regla". */
export function RuleSheet({ line, rules, onChange, onClose }: { line: RuleLine | null; rules: TasteRules; onChange: (rules: TasteRules) => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={line !== null} onClose={onClose} label={t('common.close')}>
      {line ? (
        <>
          <Text style={styles.sheetTitle}>{line.text}</Text>
          <RuleEditor line={line} rules={rules} onChange={onChange} />
          <Button
            label={t('taste.v3.remove')}
            tone="secondary"
            icon={X}
            onPress={() => {
              onChange(line.without());
              onClose();
            }}
          />
        </>
      ) : null}
    </Sheet>
  );
}

function RuleEditor({ line, rules, onChange }: { line: RuleLine; rules: TasteRules; onChange: (rules: TasteRules) => void }) {
  const { t } = useTranslation();
  const i = line.index;
  switch (line.kind) {
    case 'diet':
      return (
        <Choices
          value={rules.diet}
          options={['pescatarian', 'vegetarian', 'vegan'] as Diet[]}
          label={(diet) => t(`taste.rule.diet.${diet}`)}
          onChange={(diet) => onChange({ ...rules, diet })}
        />
      );
    case 'group':
    case 'allergen':
    case 'ingredient': {
      const key = ({ group: 'excludeGroups', allergen: 'excludeAllergens', ingredient: 'excludeIngredients' } as const)[line.kind];
      const list = rules[key] as { strength: 'never' | 'avoid' }[];
      return (
        <Choices
          value={list[i]?.strength}
          options={['avoid', 'never'] as const}
          label={(s) => (s === 'never' ? t('taste.v3.allergy') : t('taste.q.avoid.avoid'))}
          onChange={(strength) => onChange({ ...rules, [key]: list.map((rule, j) => (j === i ? { ...rule, strength } : rule)) })}
        />
      );
    }
    case 'weekly': {
      const rule = rules.weekly[i];
      const set = (field: 'max' | 'min', value: number) =>
        onChange({ ...rules, weekly: rules.weekly.map((r, j) => (j === i ? { ...r, [field]: Math.min(14, Math.max(1, value)) } : r)) });
      return (
        <View style={{ gap: 10 }}>
          {rule?.max != null ? <Stepper label={t('taste.editRule.atMost')} value={rule.max} onChange={(v) => set('max', v)} /> : null}
          {rule?.min != null ? <Stepper label={t('taste.editRule.atLeast')} value={rule.min} onChange={(v) => set('min', v)} /> : null}
        </View>
      );
    }
    case 'lunch':
    case 'dinner': {
      const slot = line.kind;
      return (
        <Choices
          value={rules.mealHeaviness[slot]}
          options={HEAVINESS}
          label={(h) => t(`taste.v3.meal.${slot}.${h}`)}
          onChange={(h) => onChange({ ...rules, mealHeaviness: { ...rules.mealHeaviness, [slot]: h } })}
        />
      );
    }
    case 'prefer':
      return (
        <Choices
          value={rules.prefer[i]?.weight}
          options={['more', 'less'] as const}
          label={(w) => t(`taste.editRule.${w}`)}
          onChange={(weight) => onChange({ ...rules, prefer: rules.prefer.map((r, j) => (j === i ? { ...r, weight } : r)) })}
        />
      );
    case 'spice':
      return <Choices value={rules.maxSpice} options={[0, 1]} label={(s) => t(`taste.v3.spice.${s}`)} onChange={(maxSpice) => onChange({ ...rules, maxSpice })} />;
  }
}

function Choices<T extends string | number>({ value, options, label, onChange }: { value: T | null | undefined; options: readonly T[]; label: (value: T) => string; onChange: (value: T) => void }) {
  return (
    <View style={styles.wrap}>
      {options.map((option) => (
        <Chip key={String(option)} label={label(option)} on={value === option} onPress={() => value !== option && onChange(option)} />
      ))}
    </View>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stepperRow}>
      <Text style={text.label}>{label}</Text>
      <View style={styles.stepper} accessibilityLabel={label}>
        <Pressable onPress={() => onChange(value - 1)} disabled={value <= 1} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('taste.editRule.fewer')}>
          <Minus size={16} color={value <= 1 ? colors.line : colors.ink} strokeWidth={2.5} />
        </Pressable>
        <Text style={[text.label, { minWidth: 70, textAlign: 'center' }]} accessibilityLiveRegion="polite">
          {t('taste.q.protein.times', { count: value })}
        </Text>
        <Pressable onPress={() => onChange(value + 1)} disabled={value >= 14} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('taste.editRule.more_')}>
          <Plus size={16} color={value >= 14 ? colors.line : colors.ink} strokeWidth={2.5} />
        </Pressable>
      </View>
    </View>
  );
}

/** The notes opened from their card: change the words, or take them away. */
export function NotesSheet({ notes, onSave, onClose }: { notes: string | null; onSave: (notes: string | null) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(notes ?? '');
  return (
    <Sheet open={notes !== null} onClose={onClose} label={t('common.close')}>
      <View style={{ gap: 4 }}>
        <Text style={styles.sheetTitle}>{t('taste.v3.also')}</Text>
        <Text style={text.lead}>{t('taste.v3.notesHint')}</Text>
      </View>
      <TextInput value={draft} onChangeText={setDraft} multiline maxLength={2000} style={styles.input} textAlignVertical="top" accessibilityLabel={t('taste.notes')} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Button
          label={t('taste.v3.removeNotes')}
          tone="secondary"
          onPress={() => {
            onSave(null);
            onClose();
          }}
          style={{ flex: 1 }}
        />
        <Button
          label={t('common.save')}
          disabled={draft.trim() === (notes ?? '').trim()}
          onPress={() => {
            onSave(draft.trim() || null);
            onClose();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 13, paddingHorizontal: 16 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  ruleText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  ruleDetail: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  summary: { backgroundColor: colors.tint, borderRadius: 20, padding: 18, gap: 8 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  summaryText: { fontFamily: fonts.uiMedium, fontSize: 16, lineHeight: 25, color: colors.ink },
  summaryFooter: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 2 },
  suggestion: { gap: 12, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  suggestionText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { height: 40, paddingHorizontal: 16, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  smallPrimary: { backgroundColor: colors.action, borderWidth: 2, borderColor: colors.ink, boxShadow: `0 2px 0 ${colors.ink}` },
  smallSecondary: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line },
  smallText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  notes: { gap: 6, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  notesText: { fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 23, color: colors.ink },
  sheetTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface },
  input: { minHeight: 110, padding: 14, borderRadius: 16, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
});
