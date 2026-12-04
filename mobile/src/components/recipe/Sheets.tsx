import { router } from 'expo-router';
import { ArrowLeftRight, CalendarCheck, CalendarPlus, Check, ExternalLink, EyeOff, FileText, Info, type LucideIcon, Package, Pencil, RefreshCw, Sparkles, Trash2, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { type Ingredient, isReextracting, platformLabel, type Recipe, useDeleteRecipe, useReextractRecipe, useUpdateRecipe } from '@/api/library';
import { useMe } from '@/api/me';
import { isProposed, type Slot, useChooseMeal, useWeekPlan } from '@/api/plan';
import { Button } from '@/components/Button';
import { PlatformIcon } from '@/components/library/bits';
import { Segmented } from '@/components/Segmented';
import { Sheet } from '@/components/Sheet';
import { scaleLine } from '@/lib/cook';
import { mealTitle } from '@/lib/meal';
import { addDays, mondayOf, parseIsoDate, today, weekDays } from '@/lib/week';
import { colors, fonts, text } from '@/theme';

import { splitAmount } from './Sections';

/** A second tap within a few seconds confirms (deleting, extracting again). */
function useConfirm(ms = 4000): [boolean, () => void, () => void] {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), ms);
    return () => clearTimeout(timer);
  }, [asking, ms]);
  return [asking, () => setAsking(true), () => setAsking(false)];
}

/**
 * "v3 · Receta · más opciones (sheet)": edit it, extract it again (it replaces the contents, so it
 * asks twice), see the original text, open it where it came from, delete it (twice too). A pack's
 * recipe is Tabooki's: instead, open its pack, report a mistake, or hide it from the library.
 */
export function MoreSheet({
  recipe,
  open,
  onClose,
  onOriginal,
  onHide,
  onReport,
}: {
  recipe: Recipe;
  open: boolean;
  onClose: () => void;
  onOriginal: () => void;
  onHide: () => void;
  onReport: () => void;
}) {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const remove = useDeleteRecipe();
  const reextract = useReextractRecipe(recipe.id!);
  const [deleting, askDelete] = useConfirm();
  const [again, askAgain, dontAgain] = useConfirm(15000);
  const source = recipe.source;
  const working = isReextracting(recipe) || reextract.isPending;
  const models = me?.extractionModels ?? [];
  const outdated = Boolean(recipe.extractedBy && models.length && !models.includes(recipe.extractedBy));

  const pack = recipe.fromPack;
  const then = (next: () => void) => () => {
    onClose();
    next();
  };

  if (pack) {
    return (
      <Sheet open={open} onClose={onClose} label={t('common.close')}>
        <Text style={styles.sheetLabel} numberOfLines={1}>
          {recipe.title}
        </Text>
        <View style={styles.rows}>
          <Row
            icon={Package}
            title={t('packs.recipe.viewPack')}
            hint={pack.title}
            onPress={then(() => router.push({ pathname: '/recetas/packs/[id]', params: { id: pack.id } }))}
          />
          {source?.originalText ? <Row icon={FileText} title={t('recipe.moreSheet.original')} hint={t('recipe.moreSheet.originalHint')} onPress={then(onOriginal)} /> : null}
          {source?.url ? (
            <Row
              iconNode={<PlatformIcon platform={source.platform} size={17} color={colors.ink} />}
              title={t('recipe.openOn', { site: platformLabel(source.platform, source.url) })}
              hint={source.author ?? undefined}
              trailing={<ExternalLink size={15} color={colors.muted} strokeWidth={2.25} />}
              onPress={() => Linking.openURL(source.url!)}
            />
          ) : null}
          <Row icon={TriangleAlert} title={t('packs.recipe.report')} hint={t('packs.recipe.reportHint')} onPress={then(onReport)} />
          <Row icon={EyeOff} danger title={t('packs.recipe.hide')} hint={t('packs.recipe.hideHint')} last onPress={then(onHide)} />
        </View>
        <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 4 }}>
          <Info size={13} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.small, { flex: 1, fontSize: 12, lineHeight: 17, color: colors.muted }]}>{t('packs.recipe.noEdit')}</Text>
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.sheetLabel} numberOfLines={1}>
        {recipe.title}
      </Text>
      <View style={styles.rows}>
        <Row
          icon={Pencil}
          title={t('recipe.moreSheet.edit')}
          hint={t('recipe.moreSheet.editHint')}
          onPress={() => {
            onClose();
            router.push({ pathname: '/edit/[id]', params: { id: recipe.id! } });
          }}
        />
        {source ? (
          <Row
            icon={RefreshCw}
            title={again ? t('recipe.reextract.confirm') : t('recipe.reextract.action')}
            hint={working ? t('recipe.reextract.working') : outdated ? t('recipe.moreSheet.reextractNewer') : t('recipe.moreSheet.reextractHint')}
            busy={working}
            strong={again}
            onPress={() => {
              if (working) return;
              if (!again) return askAgain();
              dontAgain();
              reextract.mutate();
            }}
          />
        ) : null}
        {source?.originalText ? (
          <Row
            icon={FileText}
            title={t('recipe.moreSheet.original')}
            hint={t('recipe.moreSheet.originalHint')}
            onPress={() => {
              onClose();
              onOriginal();
            }}
          />
        ) : null}
        {source?.url ? (
          <Row
            iconNode={<PlatformIcon platform={source.platform} size={17} color={colors.ink} />}
            title={t('recipe.openOn', { site: platformLabel(source.platform, source.url) })}
            hint={source.author ?? undefined}
            trailing={<ExternalLink size={15} color={colors.muted} strokeWidth={2.25} />}
            onPress={() => Linking.openURL(source.url!)}
          />
        ) : null}
        <Row
          icon={Trash2}
          danger
          title={deleting ? t('common.confirmDelete') : t('recipe.moreSheet.delete')}
          hint={t('recipe.moreSheet.deleteHint')}
          busy={remove.isPending}
          last
          onPress={() =>
            deleting
              ? remove.mutate(recipe.id!, {
                  onSuccess: () => {
                    onClose();
                    router.back();
                  },
                })
              : askDelete()
          }
        />
      </View>
      {reextract.isError ? <Text style={[text.small, { color: colors.action }]}>{t('recipe.reextract.error')}</Text> : null}
    </Sheet>
  );
}

function Row({
  icon: Icon,
  iconNode,
  title,
  hint,
  trailing,
  danger = false,
  strong = false,
  busy = false,
  last = false,
  onPress,
}: {
  icon?: LucideIcon;
  iconNode?: React.ReactNode;
  title: string;
  hint?: string;
  trailing?: React.ReactNode;
  danger?: boolean;
  strong?: boolean;
  busy?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.row, !last && styles.divider, strong && { backgroundColor: colors.tint }]}>
      <View style={[styles.rowIcon, danger && { backgroundColor: colors.tint }]}>
        {busy ? <ActivityIndicator size="small" color={colors.action} /> : (iconNode ?? (Icon ? <Icon size={17} color={danger ? colors.action : colors.ink} strokeWidth={2.25} /> : null))}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={[styles.rowTitle, danger && { color: colors.action }]}>{title}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      {trailing}
    </Pressable>
  );
}

/** "Ver el texto original": the caption or page text the recipe was read from, as it was. */
export function OriginalTextSheet({ recipe, open, onClose }: { recipe: Recipe; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.title}>{t('recipe.originalText')}</Text>
      <Text style={[text.body, { color: colors.muted }]} selectable>
        {recipe.source?.originalText}
      </Text>
    </Sheet>
  );
}

/**
 * "v3 · Receta · sustitutos (sheet)": what can stand in for an ingredient, best first, how it
 * changes the dish, and how much of it for the servings on screen.
 */
export function SubstitutesSheet({
  recipe,
  ingredient,
  factor,
  onClose,
}: {
  recipe: Recipe;
  ingredient: Ingredient | null;
  factor: number;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'es';
  const subs = (ingredient?.canonicalKey && recipe.substitutes?.[ingredient.canonicalKey]) || [];
  const line = ingredient ? scaleLine(ingredient.rawText, ingredient.quantity, factor, i18n.language) : null;
  const original = line ? splitAmount(line.text) : null;
  const name = ingredient?.name ?? original?.name ?? '';

  return (
    <Sheet open={ingredient !== null} onClose={onClose} label={t('common.close')}>
      <View style={{ gap: 2 }}>
        <Text style={styles.eyebrow}>{t('recipe.substitutes.insteadOf')}</Text>
        <Text style={[styles.title, { textTransform: 'none' }]}>{name.charAt(0).toLocaleUpperCase() + name.slice(1)}</Text>
        {original?.amount ? (
          <Text style={[text.small, { color: colors.muted }]}>{t('recipe.substitutes.calls', { amount: original.amount, count: Math.round((recipe.servings || 1) * factor) })}</Text>
        ) : null}
      </View>
      {subs.map((s, i) => {
        const amount = ingredient ? splitAmount(scaleLine(ingredient.rawText, ingredient.quantity, factor * s.ratio, i18n.language).text).amount : '';
        return (
          <View key={s.key} style={[styles.subCard, i === 0 && { borderColor: colors.ink }]}>
            <ArrowLeftRight size={17} color={colors.ink} strokeWidth={2.25} />
            <View style={{ flex: 1, gap: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={[text.label, { fontSize: 15 }]}>{s.name[lang].charAt(0).toLocaleUpperCase() + s.name[lang].slice(1)}</Text>
                {i === 0 ? (
                  <View style={styles.best}>
                    <Text style={[styles.rowHint, { color: colors.action, fontFamily: fonts.uiBold }]}>{t('recipe.substitutes.best')}</Text>
                  </View>
                ) : null}
              </View>
              {s.note ? <Text style={styles.rowHint}>{s.note[lang]}</Text> : null}
            </View>
            {amount ? <Text style={text.label}>{amount}</Text> : null}
          </View>
        );
      })}
    </Sheet>
  );
}

const SLOTS: Slot[] = ['lunch', 'dinner'];

/**
 * "v3 · Añadir al menú (sheet)": leave it for the next menu (the planner fits it in), or put it on a
 * day and meal, this week or next. A week without a menu yet keeps it there, locked, and the rest
 * is planned around it (FEATURES.md 3.0 B).
 */
export function AddToMenuSheet({ recipe, open, onClose }: { recipe: Recipe; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const now = today();
  const thisWeek = mondayOf(now);
  const [week, setWeek] = useState(thisWeek);
  const plan = useWeekPlan(week);
  const proposed = isProposed(plan.data);
  const days = weekDays(week);
  const [day, setDay] = useState<string | null>(null);
  const selectedDay = day && days.includes(day) && day >= now ? day : (days.find((d) => d >= now) ?? days[0]);
  const entryAt = (slot: Slot) => plan.data?.entries?.find((e) => e.date === selectedDay && e.slot === slot);
  const suits = (s: Slot) => !recipe.mealTypes?.length || recipe.mealTypes.includes(s);
  const preferred = SLOTS.find((s) => suits(s) && !entryAt(s)) ?? SLOTS.find(suits) ?? 'dinner';
  const [slotChoice, setSlot] = useState<Slot | null>(null);
  const slot = slotChoice ?? preferred;
  const updateRecipe = useUpdateRecipe(recipe.id!);
  const choose = useChooseMeal();
  const [done, setDone] = useState<{ date: string; slot: Slot } | null>(null);
  const entry = entryAt(slot);
  const already = entry?.recipe?.id === recipe.id || entry?.side?.id === recipe.id;
  // A side or a starter added to a meal whose dish is a main goes with it, rather than replacing it.
  const asSide = (recipe.course === 'side' || recipe.course === 'starter') && entry?.recipe?.course === 'main';
  const dayLabel = (date: string) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric' }).format(parseIsoDate(date)).replace(',', '');
  const where = { day: dayLabel(selectedDay), meal: t(`meal.${slot}`).toLowerCase() };

  const close = () => {
    setDone(null);
    setDay(null);
    setSlot(null);
    onClose();
  };
  // The server puts a side or starter with a main rather than in its place, like the notice says.
  const confirm = () => choose.mutate({ date: selectedDay, slot, recipe: recipe.id! }, { onSuccess: () => setDone({ date: selectedDay, slot }) });

  if (done) {
    return (
      <Sheet open={open} onClose={close} label={t('common.close')}>
        <Text style={styles.title}>{t('menu.added')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CalendarCheck size={20} color={colors.action} strokeWidth={2.25} />
          <Text style={[text.body, { flex: 1 }]}>{t('menu.addedTo', { day: dayLabel(done.date), meal: t(`meal.${done.slot}`).toLowerCase() })}</Text>
        </View>
        <Button label={t('menu.ok')} onPress={close} />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      label={t('common.close')}
      footer={
        <Button
          label={already ? t('menu.already') : t('menu.addToDay', where)}
          icon={CalendarPlus}
          busy={choose.isPending}
          disabled={plan.isPending || already}
          onPress={confirm}
        />
      }>
      <Text style={styles.title}>{t('menu.title')}</Text>
      <Pressable
        onPress={() => updateRecipe.mutate({ planNext: !recipe.planNext })}
        accessibilityRole="button"
        accessibilityState={{ selected: recipe.planNext }}
        style={[styles.queue, recipe.planNext && { borderColor: colors.ink, borderWidth: 2 }]}>
        <View style={[styles.queueIcon, recipe.planNext && { backgroundColor: colors.action }]}>
          {recipe.planNext ? <Check size={18} color={colors.onAction} strokeWidth={2.75} /> : <Sparkles size={18} color={colors.action} strokeWidth={2.25} />}
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={[text.label, { fontSize: 15 }]}>{recipe.planNext ? t('menu.queued') : t('menu.queue')}</Text>
          <Text style={styles.rowHint}>{recipe.planNext ? t('menu.queuedHint') : t('menu.queueHint')}</Text>
        </View>
      </Pressable>

      <Text style={styles.eyebrow}>{t('menu.orPickDayShort')}</Text>
      <Segmented
        outline
        label={t('menu.week')}
        value={week}
        onChange={(w) => {
          if (w) setWeek(w);
          setDay(null);
          setSlot(null);
        }}
        options={[
          { value: thisWeek, label: t('menu.thisWeek') },
          { value: addDays(thisWeek, 7), label: t('menu.nextWeek') },
        ]}
      />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {days.map((date) => {
          const past = date < now;
          const on = date === selectedDay;
          return (
            <Pressable
              key={date}
              disabled={past}
              onPress={() => {
                setDay(date);
                setSlot(null);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: past }}
              accessibilityLabel={dayLabel(date)}
              style={[styles.day, on && styles.dayOn, past && { opacity: 0.35 }]}>
              <Text style={[styles.dayLetter, on && { color: colors.onAction }]}>
                {new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' }).format(parseIsoDate(date))}
              </Text>
              <Text style={[styles.dayNumber, on && { color: colors.onAction }]}>{parseIsoDate(date).getDate()}</Text>
            </Pressable>
          );
        })}
      </View>
      <Segmented outline label={t('menu.meal')} value={slot} onChange={(s) => s && setSlot(s)} options={SLOTS.map((s) => ({ value: s, label: t(`meal.${s}`) }))} />

      {plan.isPending ? (
        <ActivityIndicator color={colors.action} />
      ) : (
        <View style={styles.notice}>
          <CalendarCheck size={17} color={colors.action} strokeWidth={2.25} />
          <Text style={[text.small, { flex: 1 }]}>
            {already
                ? t('menu.already')
                : asSide && entry?.recipe
                  ? entry.side
                    ? t('menu.replacesSideOn', { title: entry.side.title, main: entry.recipe.title, ...where })
                    : t('menu.goesWithOn', { title: entry.recipe.title, ...where })
                  : entry?.recipe
                    ? t('menu.replacesOn', { title: mealTitle(entry), ...where })
                    : proposed
                      ? t('menu.freeOn', where)
                      : t('menu.staysUnplanned', { noMenu: week === thisWeek ? t('today.noPlanThisWeek') : t('menu.nextWeekNoMenu'), title: recipe.title, ...where })}
          </Text>
        </View>
      )}
      {choose.isError ? <Text style={[text.small, { color: colors.action }]}>{t('plan.error')}</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheetLabel: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.muted },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 34, color: colors.ink },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  rows: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  rowIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  rowHint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  subCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 18,
  },
  best: { paddingVertical: 1, paddingHorizontal: 6, borderRadius: 6, backgroundColor: colors.tint },
  queue: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  queueIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  day: { flex: 1, height: 58, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayLetter: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 15, color: colors.muted, textTransform: 'uppercase' },
  dayNumber: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 22, color: colors.ink },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.tint },
});
