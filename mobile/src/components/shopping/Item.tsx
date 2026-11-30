import { ArrowLeftRight, Check, CloudUpload, Ellipsis, House, ListX, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import type { MealPlan } from '@/api/plan';
import { AISLES, type ListScope, type ShoppingItem, useAddItem, useCheckItem, useRemoveItem, useUpdateIngredient } from '@/api/shopping';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { dishesOf } from '@/lib/meal';
import { AISLE_ICON, capitalize, formatAmounts, mealOrder } from '@/lib/shopping';
import { toast } from '@/lib/toast';
import { parseIsoDate } from '@/lib/week';
import { colors, fonts } from '@/theme';

let undoCounter = 0;

/**
 * "Item compra v3": one line, for scanning in the shop. The circle ticks it off; "…" says what it's
 * for and where it goes; what you typed yourself has an × instead. A tick not sent yet (offline)
 * shows a cloud until it is.
 */
export function ItemRow({
  item,
  scope,
  waiting,
  last,
  onMore,
}: {
  item: ShoppingItem;
  scope: ListScope;
  waiting: boolean;
  last?: boolean;
  onMore: (item: ShoppingItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const check = useCheckItem();
  const remove = useRemoveItem();
  const add = useAddItem();
  const amounts = formatAmounts(item.amounts, t, i18n.language);
  const typing = item.key.startsWith('pending:');
  const name = capitalize(item.name, i18n.language);
  // Gone in one tap, so it can be put back: its name is what was typed.
  const removeTyped = () => {
    remove.mutate({ ...scope, key: item.key });
    toast({ title: t('shopping.removed'), icon: ListX, action: { label: t('common.undo'), run: () => add.mutate({ ...scope, text: item.name, tempKey: `pending:undo-${++undoCounter}` }) } });
  };

  return (
    <View style={[styles.row, !last && styles.divider]}>
      <Pressable
        style={styles.tick}
        disabled={typing}
        onPress={() => check.mutate({ ...scope, key: item.key, checked: !item.checked })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: Boolean(item.checked) }}
        accessibilityLabel={amounts ? `${name}, ${amounts}` : name}>
        <View style={[styles.circle, item.checked && styles.circleOn]}>{item.checked ? <Check size={15} color={colors.onAction} strokeWidth={3} /> : null}</View>
        <Text style={[styles.name, item.checked && styles.nameDone]} numberOfLines={2}>
          {name}
        </Text>
        {amounts ? <Text style={[styles.amount, item.checked && { color: colors.muted }]}>{amounts}</Text> : null}
      </Pressable>
      {waiting ? (
        <View style={styles.more} accessibilityLabel={t('shopping.waiting')}>
          <CloudUpload size={18} color={colors.muted} strokeWidth={2.25} />
        </View>
      ) : item.manual ? (
        <Pressable style={styles.more} disabled={typing} onPress={removeTyped} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('shopping.removeItem', { name: item.name })}>
          <X size={18} color={colors.muted} strokeWidth={2.25} />
        </Pressable>
      ) : (
        <Pressable style={styles.more} onPress={() => onMore(item)} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('shopping.fix', { name: item.name })}>
          <Ellipsis size={18} color={colors.muted} strokeWidth={2.25} />
        </Pressable>
      )}
    </View>
  );
}

/**
 * "v3 · Compra · ingrediente": what it's for (each meal and how much), what to buy if they haven't
 * got it, which aisle it goes in and whether it's always at home. The fixes stick for every list.
 */
export function ItemSheet({ item, plan, onClose }: { item: ShoppingItem | null; plan: MealPlan | null | undefined; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const update = useUpdateIngredient();
  const entries = new Map((plan?.entries ?? []).map((e) => [e.id!, e]));
  const uses = (item?.uses ?? [])
    .map((use) => {
      const entry = entries.get(use.entry);
      // Of a two-dish meal, the dish (or both) that needs it.
      const dishes = dishesOf(entry).filter((dish) => use.dishes.includes(dish.id!));
      return { use, entry, dishes: dishes.length ? dishes : dishesOf(entry) };
    })
    .filter((u) => u.entry?.recipe)
    .sort((a, b) => mealOrder(a.entry!).localeCompare(mealOrder(b.entry!)));
  const day = (iso: string) => capitalize(new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(parseIsoDate(iso)).replace('.', ''), i18n.language);

  return (
    <Sheet open={item !== null} onClose={onClose} label={t('common.close')}>
      {item ? (
        <>
          <View>
            <View style={styles.titleRow}>
              <Text style={styles.title}>{capitalize(item.name, i18n.language)}</Text>
              <Text style={styles.titleAmount}>{formatAmounts(item.amounts, t, i18n.language)}</Text>
            </View>
            <Text style={styles.sub}>{t(`shopping.aisle.${item.aisle ?? 'other'}`)}</Text>
          </View>

          {uses.length ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.label}>{t('shopping.item.para')}</Text>
              {uses.map(({ use, entry, dishes }) => (
                <View key={use.entry} style={styles.use}>
                  <Thumbnail src={dishes[0]?.source?.thumbnail} style={styles.thumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.useTitle} numberOfLines={1}>
                      {dishes.map((dish) => dish.title).join(' + ')}
                    </Text>
                    <Text style={styles.useWhen}>{t('shopping.item.when', { day: day(entry!.date!), meal: t(`meal.${entry!.slot}`).toLocaleLowerCase(i18n.language) })}</Text>
                  </View>
                  <Text style={styles.useAmount}>{formatAmounts(use.amounts, t, i18n.language)}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {item.substitutes?.length ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.label}>{t('shopping.item.ifNone')}</Text>
              <View style={styles.wrap}>
                {item.substitutes.map((s) => (
                  <View key={s} style={styles.sub_}>
                    <ArrowLeftRight size={12} color={colors.ink} strokeWidth={2.25} />
                    <Text style={styles.subText}>{s}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {item.ingredientId ? (
            <>
              <View style={{ gap: 8 }}>
                <Text style={styles.label}>{t('shopping.item.aisle')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 20 }}>
                  {AISLES.map((aisle) => {
                    const on = aisle === item.aisle;
                    const Icon = AISLE_ICON[aisle];
                    return (
                      <Pressable
                        key={aisle}
                        disabled={update.isPending}
                        onPress={() => !on && update.mutate({ id: item.ingredientId!, aisle })}
                        style={[styles.aisle, on && styles.aisleOn]}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}>
                        <Icon size={14} color={on ? colors.onAction : colors.ink} strokeWidth={2.25} />
                        <Text style={[styles.aisleText, on && { color: colors.onAction }]}>{t(`shopping.aisle.${aisle}`)}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
              <Pressable
                style={styles.staple}
                disabled={update.isPending}
                onPress={() => update.mutate({ id: item.ingredientId!, staple: !item.staple })}
                accessibilityRole="switch"
                accessibilityState={{ checked: item.staple }}
                accessibilityLabel={t('shopping.item.alwaysHome')}>
                <House size={18} color={colors.ink} strokeWidth={2.25} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.stapleTitle}>{t('shopping.item.alwaysHome')}</Text>
                  <Text style={styles.stapleHint}>{t('shopping.item.alwaysHomeHint')}</Text>
                </View>
                <Switch
                  value={item.staple}
                  disabled={update.isPending}
                  onValueChange={(staple) => update.mutate({ id: item.ingredientId!, staple })}
                  trackColor={{ false: colors.line, true: colors.ink }}
                  thumbColor={colors.surface}
                  importantForAccessibility="no"
                />
              </Pressable>
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 50, gap: 4 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  tick: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  circle: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  circleOn: { backgroundColor: colors.ink },
  name: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 16, lineHeight: 23, color: colors.ink },
  nameDone: { color: colors.muted },
  amount: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink, fontVariant: ['tabular-nums'] },
  more: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 35, color: colors.ink, flexShrink: 1 },
  titleAmount: { fontFamily: fonts.uiBold, fontSize: 20, lineHeight: 29, color: colors.muted },
  sub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  label: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  use: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 36, height: 36, borderRadius: 10, borderWidth: 1.5, borderColor: colors.ink },
  useTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  useWhen: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  useAmount: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sub_: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  subText: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  aisle: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  aisleOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  aisleText: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  staple: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  stapleTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  stapleHint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
});
