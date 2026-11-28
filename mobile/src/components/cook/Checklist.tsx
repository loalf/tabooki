import { Check, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Ingredient } from '@/api/library';
import { splitAmount } from '@/components/recipe/Sections';
import { scaleLine } from '@/lib/cook';
import { groupIngredients } from '@/lib/recipeText';
import { colors, fonts } from '@/theme';

/**
 * The ingredients to get ready, scaled to the servings: amount, then what. A tick per line; the
 * lines the amount couldn't be scaled in say so ("× ajusta tú"). The same list in "Prepara" and
 * in the sheet mid-step, sharing the ticks.
 */
export function Checklist({
  ingredients,
  factor,
  checked,
  onToggle,
}: {
  ingredients: Ingredient[];
  factor: number;
  checked: ReadonlySet<number>;
  onToggle: (index: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const groups = groupIngredients(ingredients);
  // Each line's position in the whole list, which is what `checked` holds.
  const starts = groups.map((_, g) => groups.slice(0, g).reduce((sum, group) => sum + group.items.length, 0));
  return (
    <View>
      {groups.map((group, g) => (
        <View key={g} style={g ? { paddingTop: 14 } : null}>
          {group.name ? <Text style={styles.group}>{group.name}</Text> : null}
          {group.items.map((ingredient, n) => {
            const index = starts[g] + n;
            const line = scaleLine(ingredient.rawText, ingredient.quantity, factor, i18n.language);
            const { amount, name } = splitAmount(line.text);
            const done = checked.has(index);
            const adjust = !line.scaled && factor !== 1;
            return (
              <Pressable
                key={index}
                onPress={() => onToggle(index)}
                style={[styles.row, ingredient.optional && { opacity: 0.6 }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: done }}
                accessibilityLabel={adjust ? `${line.text}, ${t('cook.notScaled')}` : line.text}>
                <View style={[styles.box, done && styles.boxOn]}>{done ? <Check size={16} color={colors.onAction} strokeWidth={3} /> : null}</View>
                <Text style={[styles.amount, done && styles.done]}>{amount}</Text>
                <Text style={[styles.name, done && styles.done]}>{name}</Text>
                {adjust ? (
                  <View style={styles.adjust}>
                    <X size={11} color={colors.action} strokeWidth={2.75} />
                    <Text style={styles.adjustText}>{t('cook.adjust')}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase', paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.ink },
  amount: { width: 84, fontFamily: fonts.uiBold, fontSize: 16, lineHeight: 22, color: colors.ink },
  name: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 16, lineHeight: 22, color: colors.ink },
  done: { color: colors.muted },
  adjust: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 9, borderWidth: 1.5, borderColor: colors.action },
  adjustText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 16, color: colors.action },
});
