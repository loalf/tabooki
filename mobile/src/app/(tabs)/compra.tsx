import { router } from 'expo-router';
import { CalendarPlus, Check, ChevronDown, ChevronUp, House, Loader, PencilLine, Plus, Share as ShareIcon, ShoppingBasket, Utensils, WifiOff, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { MealPlan } from '@/api/plan';
import { AISLES, type ListScope, type ShoppingItem, useAddItem, useCheckItem, useShoppingList, useWaitingKeys } from '@/api/shopping';
import { Button } from '@/components/Button';
import { Sello } from '@/components/Sello';
import { ItemRow, ItemSheet } from '@/components/shopping/Item';
import { MealsSheet, presetMeals, sameMeals } from '@/components/shopping/MealsSheet';
import { AISLE_ICON, capitalize, formatAmounts, plannedMeals, toBuy, useOnline, useShoppingWeek } from '@/lib/shopping';
import { addDays, parseIsoDate, today } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

let addCounter = 0;

/**
 * "v3 · Compra": the menu's shopping list, laid out for the shop. What's left and a bar; which
 * meals it's for (the whole week, or a couple of them); a quick add; then aisle by aisle, what
 * you typed yourself, "Antes de salir" (what's usually at home), and ticked things in the cart.
 * Ticked off live with whoever else is shopping, and offline. No week arrows: it follows the menu.
 */
export default function Compra() {
  const { t, i18n } = useTranslation();
  const shopping = useShoppingWeek();
  const week = shopping.week;
  const plan = shopping.plan;
  // Which meals, for this week; meals no longer on the menu drop out.
  const [chosen, setChosen] = useState<{ week: string; meals: string[] | null }>({ week, meals: null });
  const onMenu = new Set(plannedMeals(plan).map((e) => e.id!));
  const kept = chosen.week === week && chosen.meals ? chosen.meals.filter((id) => onMenu.has(id)) : null;
  const meals = kept?.length ? kept : null;
  const scope: ListScope = { week, meals: meals ?? undefined };

  const list = useShoppingList(scope, { enabled: !shopping.pending });
  const whole = useShoppingList({ week }, { live: false, enabled: !shopping.pending && meals !== null });
  const waiting = useWaitingKeys();
  const online = useOnline();
  const [picking, setPicking] = useState(false);
  const [more, setMore] = useState<ShoppingItem | null>(null);
  const [showCart, setShowCart] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const items = list.data?.items ?? [];
  const buying = toBuy(items);
  const staples = items.filter((i) => i.staple && !i.manual);
  // A tick not sent yet stays where it is, with its cloud, until it is.
  const open = buying.filter((i) => !i.checked || waiting.has(i.key));
  const inCart = buying.filter((i) => i.checked && !waiting.has(i.key));
  const sorting = open.filter((i) => i.sorting && !i.manual);
  const byAisle = AISLES.map((aisle) => [aisle, open.filter((i) => !i.manual && !i.sorting && i.aisle === aisle)] as const).filter(([, rows]) => rows.length);
  const mine = open.filter((i) => i.manual);
  const planned = Boolean(list.data?.planned);
  const mealCount = list.data?.meals ?? 0;
  const done = buying.length > 0 && open.length === 0;

  const subtitle = planned
    ? t(shopping.which === 'next' ? 'shopping.sub.nextWeek' : 'shopping.sub.thisWeek', { count: plannedMeals(plan).length })
    : t('shopping.sub.week', { date: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(parseIsoDate(week)).replace('.', '') });

  const share = () => {
    const lines = open.map((i) => {
      const amounts = formatAmounts(i.amounts, t, i18n.language);
      return `• ${capitalize(i.name, i18n.language)}${amounts ? ` (${amounts})` : ''}`;
    });
    void Share.share({ title: t('shopping.shareTitle'), message: `${t('shopping.shareTitle')}\n${lines.join('\n')}` });
  };
  const refresh = async () => {
    setRefreshing(true);
    await list.refetch();
    setRefreshing(false);
  };
  const rows = (section: ShoppingItem[]) =>
    section.map((item, i) => <ItemRow key={item.key} item={item} scope={scope} waiting={waiting.has(item.key)} last={i === section.length - 1} onMore={setMore} />);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.action} colors={[colors.action]} />}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} accessibilityRole="header">
              {t('tabs.shopping')}
            </Text>
            {list.data ? <Text style={styles.sub}>{subtitle}</Text> : null}
          </View>
          {open.length > 0 ? (
            <Pressable onPress={share} style={styles.share} accessibilityRole="button" accessibilityLabel={t('shopping.share')}>
              <ShareIcon size={20} color={colors.ink} strokeWidth={2.25} />
            </Pressable>
          ) : null}
        </View>

        {!online ? (
          <View style={styles.offline} accessibilityRole="alert">
            <WifiOff size={17} color={colors.onAction} strokeWidth={2.25} />
            <Text style={styles.offlineText}>{t('shopping.offline')}</Text>
          </View>
        ) : null}

        {list.isPending || shopping.pending ? (
          <View style={{ gap: 12 }}>
            <View style={{ height: 45, borderRadius: 12, backgroundColor: colors.sunk }} />
            <View style={{ height: 44, borderRadius: 14, backgroundColor: colors.sunk }} />
            <View style={{ height: 260, borderRadius: 18, backgroundColor: colors.sunk }} />
          </View>
        ) : list.isError && !list.data ? (
          <Text style={text.lead}>{t('shopping.loadError')}</Text>
        ) : !planned ? (
          // No menu: plan it, or jot things down anyway (they're listed below).
          <>
            <NoMenu week={week} scope={scope} />
            {items.length ? <Section icon={PencilLine} title={t('shopping.mine')} count={items.length}>{rows(items)}</Section> : null}
          </>
        ) : (
          <>
            {done ? (
              <View style={styles.done}>
                <Sello size={64} />
                <Text style={styles.doneTitle}>{t('shopping.allDone')}</Text>
                <Text style={styles.doneSub}>{t('shopping.doneSub', { done: inCart.length, total: buying.length, count: mealCount })}</Text>
              </View>
            ) : buying.length ? (
              <Progress left={open.length} total={buying.length} />
            ) : null}
            {done && buying.length ? <Bar ratio={1} /> : null}

            {planned && !done ? <ForMeals plan={plan} meals={meals} count={mealCount} onOpen={() => setPicking(true)} onClear={() => setChosen({ week, meals: null })} /> : null}
            {list.data?.classifying && !done ? (
              <View style={styles.sorting}>
                <Loader size={17} color={colors.ink} strokeWidth={2.25} />
                <Text style={styles.sortingText}>{sorting.length ? t('shopping.sorting', { count: sorting.length }) : t('shopping.classifying')}</Text>
              </View>
            ) : null}
            {!done ? <QuickAdd scope={scope} /> : null}

            {sorting.length ? <Section icon={AISLE_ICON.other} title={t('shopping.noAisle')} count={sorting.length} muted>{rows(sorting)}</Section> : null}
            {byAisle.map(([aisle, section]) => (
              <Section key={aisle} icon={AISLE_ICON[aisle]} title={t(`shopping.aisle.${aisle}`)} count={section.length}>
                {rows(section)}
              </Section>
            ))}
            {mine.length ? <Section icon={PencilLine} title={t('shopping.mine')} count={mine.length}>{rows(mine)}</Section> : null}

            {staples.length ? <BeforeYouGo staples={staples} scope={scope} onMore={setMore} /> : null}
            {inCart.length ? (
              <View style={styles.cart}>
                <Pressable onPress={() => setShowCart(!showCart)} style={styles.cartHead} accessibilityRole="button" accessibilityState={{ expanded: showCart }}>
                  <View style={styles.cartCheck}>
                    <Check size={14} color={colors.onAction} strokeWidth={3} />
                  </View>
                  <Text style={styles.cartTitle}>{t('shopping.inCart', { count: inCart.length })}</Text>
                  {showCart ? <ChevronUp size={18} color={colors.ink} strokeWidth={2.25} /> : <ChevronDown size={18} color={colors.ink} strokeWidth={2.25} />}
                </Pressable>
                {showCart ? <View style={{ paddingHorizontal: 14 }}>{rows(inCart)}</View> : null}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <ItemSheet item={more ? (items.find((i) => i.key === more.key) ?? more) : null} plan={plan} onClose={() => setMore(null)} />
      <MealsSheet
        open={picking}
        plan={plan}
        list={meals === null ? list.data : whole.data}
        selected={meals}
        onClose={() => setPicking(false)}
        onApply={(next) => {
          setChosen({ week, meals: next });
          setPicking(false);
        }}
      />
    </SafeAreaView>
  );
}

function Progress({ left, total }: { left: number; total: number }) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.progressLine}>
        <Text style={styles.left}>{t('shopping.leftCount', { count: left })}</Text>
        <Text style={styles.of}>{t('shopping.of', { total })}</Text>
      </View>
      <Bar ratio={(total - left) / total} />
    </View>
  );
}

function Bar({ ratio }: { ratio: number }) {
  return (
    <View style={styles.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}>
      <View style={[styles.barDone, { width: `${ratio * 100}%` }]} />
    </View>
  );
}

/** "Para toda la semana · 13 comidas", or, shopping for a couple of meals, "Para 2 comidas · pasta de hoy y salmón del dom". */
function ForMeals({ plan, meals, count, onOpen, onClear }: { plan: MealPlan | null | undefined; meals: string[] | null; count: number; onOpen: () => void; onClear: () => void }) {
  const { t, i18n } = useTranslation();
  if (meals === null) {
    return (
      <Pressable onPress={onOpen} style={styles.para} accessibilityRole="button" accessibilityHint={t('shopping.para.open')}>
        <Utensils size={16} color={colors.ink} strokeWidth={2.25} />
        <View style={styles.paraText}>
          <Text style={styles.paraTitle}>{t('shopping.para.week')}</Text>
          <Text style={styles.paraSub}>{t('shopping.para.count', { count })}</Text>
        </View>
        <View style={styles.paraEnd}>
          <ChevronDown size={16} color={colors.ink} strokeWidth={2.25} />
        </View>
      </Pressable>
    );
  }
  return (
    <View style={[styles.para, styles.paraOn]}>
      <Pressable onPress={onOpen} style={styles.paraOpen} accessibilityRole="button" accessibilityHint={t('shopping.para.open')}>
        <Utensils size={16} color={colors.onAction} strokeWidth={2.25} />
        <View style={styles.paraText}>
          <Text style={[styles.paraTitle, { color: colors.onAction }]}>{t('shopping.para.meals', { count: meals.length })}</Text>
          <Text style={[styles.paraSub, { color: colors.onAction, opacity: 0.8, flexShrink: 1 }]} numberOfLines={1}>
            {describe(plan, meals, t, i18n.language)}
          </Text>
        </View>
      </Pressable>
      <Pressable onPress={onClear} style={[styles.paraEnd, { backgroundColor: 'rgba(255, 249, 236, 0.15)' }]} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('shopping.para.clear')}>
        <X size={16} color={colors.onAction} strokeWidth={2.25} />
      </Pressable>
    </View>
  );
}

/** "pasta de hoy y salmón del dom": each dish by its first word, and when. */
function describe(plan: MealPlan | null | undefined, meals: string[], t: ReturnType<typeof useTranslation>['t'], locale: string): string {
  if (sameMeals(meals, presetMeals(plan, 'today'))) return t('shopping.para.onlyToday');
  if (sameMeals(meals, presetMeals(plan, 'fromToday'))) return t('shopping.para.fromToday');
  const now = today();
  const parts = plannedMeals(plan)
    .filter((e) => meals.includes(e.id!))
    .map((e) => {
      const when =
        e.date === now
          ? t('shopping.para.today')
          : e.date === addDays(now, 1)
            ? t('shopping.para.tomorrow')
            : t('shopping.para.day', { day: new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseIsoDate(e.date!)).replace('.', '') });
      return t('shopping.para.dish', { dish: (e.recipe?.title ?? '').split(/\s+/)[0].toLocaleLowerCase(locale), when });
    });
  if (parts.length <= 2) return parts.length === 2 ? t('shopping.para.and', { a: parts[0], b: parts[1] }) : (parts[0] ?? '');
  return t('shopping.para.more', { list: parts.slice(0, 2).join(', '), count: parts.length - 2 });
}

/** Add anything, like a note: it goes under "Lo que añadisteis". The field stays open for the next one. */
function QuickAdd({ scope }: { scope: ListScope }) {
  const { t } = useTranslation();
  const add = useAddItem();
  const [value, setValue] = useState('');
  const input = useRef<TextInputInstance>(null);
  const submit = () => {
    const text = value.trim();
    if (!text) return;
    add.mutate({ ...scope, text, tempKey: `pending:${++addCounter}` });
    setValue('');
  };
  return (
    <Pressable style={styles.add} onPress={() => input.current?.focus()}>
      <Plus size={17} color={colors.muted} strokeWidth={2.25} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={setValue}
        onSubmitEditing={submit}
        submitBehavior="submit"
        returnKeyType="done"
        maxLength={200}
        placeholder={t('shopping.addPlaceholder')}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('shopping.addPlaceholder')}
        style={styles.addInput}
      />
      {value.trim() ? (
        <Pressable onPress={submit} style={styles.addButton} accessibilityRole="button" accessibilityLabel={t('shopping.add')}>
          <Plus size={18} color={colors.onAction} strokeWidth={2.5} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Section({ icon: Icon, title, count, muted, children }: { icon: typeof Plus; title: string; count: number; muted?: boolean; children: React.ReactNode }) {
  const { i18n } = useTranslation();
  return (
    <View>
      <View style={styles.sectionHead}>
        <Icon size={16} color={muted ? colors.muted : colors.action} strokeWidth={2.25} />
        <Text style={[styles.sectionTitle, muted && { color: colors.muted }]} accessibilityRole="header">
          {title.toLocaleUpperCase(i18n.language)}
        </Text>
        <Text style={styles.sectionCount}>{count}</Text>
      </View>
      {children}
    </View>
  );
}

/**
 * "Antes de salir: ¿tenéis esto?": what's usually at home, to check before going out. Tap one you
 * have; a long press says more (and can take it off this list).
 */
function BeforeYouGo({ staples, scope, onMore }: { staples: ShoppingItem[]; scope: ListScope; onMore: (item: ShoppingItem) => void }) {
  const { t } = useTranslation();
  const check = useCheckItem();
  return (
    <View style={styles.before}>
      <View style={styles.beforeHead}>
        <House size={16} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.beforeTitle}>{t('shopping.beforeYouGo')}</Text>
      </View>
      <View style={styles.chips}>
        {staples.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => check.mutate({ ...scope, key: item.key, checked: !item.checked })}
            onLongPress={() => onMore(item)}
            style={[styles.staple, item.checked && styles.stapleOn]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: Boolean(item.checked) }}
            accessibilityLabel={t(item.checked ? 'shopping.haveIt' : 'shopping.notYet', { name: item.name })}>
            {item.checked ? <Check size={13} color={colors.muted} strokeWidth={2.75} /> : null}
            <Text style={[styles.stapleText, item.checked && styles.stapleTextOn]}>{item.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** "Esta semana no tiene menú": plan it, or jot something down anyway. */
function NoMenu({ week, scope }: { week: string; scope: ListScope }) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <ShoppingBasket size={34} color={colors.action} strokeWidth={2} />
        </View>
        <Text style={styles.emptyTitle}>{t('shopping.noPlanTitle')}</Text>
        <Text style={styles.emptyText}>{t('shopping.noPlan')}</Text>
      </View>
      <Button label={t('shopping.toPlan')} icon={CalendarPlus} onPress={() => router.navigate({ pathname: '/menu', params: { week } })} />
      <View style={styles.or}>
        <View style={styles.orLine} />
        <Text style={styles.orText}>{t('shopping.orJot')}</Text>
        <View style={styles.orLine} />
      </View>
      <QuickAdd scope={scope} />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { gap: 16, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.display, fontSize: 30, lineHeight: 42, color: colors.ink },
  sub: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted },
  share: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    boxShadow: `0 2px 0 ${colors.ink}`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.ink },
  offlineText: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.onAction },
  progressLine: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  left: { fontFamily: fonts.uiBold, fontSize: 20, lineHeight: 29, color: colors.ink },
  of: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 22, color: colors.muted },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.sunk, overflow: 'hidden' },
  barDone: { height: 8, borderRadius: 4, backgroundColor: colors.ink },
  para: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 14, paddingRight: 8, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  paraOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  paraOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  paraText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  paraTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  paraSub: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  paraEnd: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sorting: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.tint },
  sortingText: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 18, color: colors.ink },
  add: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingLeft: 14, paddingRight: 6, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  addInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 14, color: colors.ink, paddingVertical: 10 },
  addButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, paddingBottom: 2 },
  sectionTitle: { flex: 1, fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.2, color: colors.ink },
  sectionCount: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  before: { gap: 10, padding: 14, borderRadius: 18, backgroundColor: colors.sunk },
  beforeHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  beforeTitle: { flex: 1, fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  staple: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  stapleOn: { backgroundColor: 'transparent' },
  stapleText: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.ink },
  stapleTextOn: { color: colors.muted, textDecorationLine: 'line-through' },
  cart: { borderRadius: 16, borderWidth: 1.5, borderColor: colors.line },
  cartHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  cartCheck: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  cartTitle: { flex: 1, fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  done: { alignItems: 'center', gap: 12, paddingTop: 28, paddingHorizontal: 12, paddingBottom: 8 },
  doneTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 35, color: colors.ink, textAlign: 'center' },
  doneSub: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  empty: { alignItems: 'center', gap: 14, paddingTop: 40, paddingHorizontal: 12, paddingBottom: 8 },
  emptyIcon: { width: 72, height: 72, borderRadius: 24, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: fonts.display, fontSize: 21, lineHeight: 30, color: colors.ink, textAlign: 'center' },
  emptyText: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 22, color: colors.muted, textAlign: 'center', maxWidth: 290 },
  or: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  orLine: { flex: 1, height: 1.5, backgroundColor: colors.line },
  orText: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
});
