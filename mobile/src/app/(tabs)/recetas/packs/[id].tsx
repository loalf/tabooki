import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Check, ChevronRight, Info, Package, Plus, Timer, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Pack, type PackRecipe, useAddPacks, useHidePackRecipe, useLeavePack, usePack } from '@/api/packs';
import { useOnMenu } from '@/api/plan';
import { Button } from '@/components/Button';
import { Sello } from '@/components/Sello';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { formatDaysAgo, formatWeekday } from '@/lib/format';
import { colors, fonts, text } from '@/theme';

const HERO = 240;

/**
 * "Pack" and "Pack · añadido" (design page Packs): what the pack is and its recipes. Not added,
 * a bar adds them all; added, its state says how many are in the library, and recipes the
 * household hid stay in the list, faded, with "Mostrar".
 */
export default function PackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const pack = usePack(id);
  const add = useAddPacks();
  const [leaving, setLeaving] = useState(false);

  if (!pack.data) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 12, paddingHorizontal: 20, gap: 16 }]}>
        <BackButton />
        {pack.isError ? <Text style={text.lead}>{t('packs.pack.gone')}</Text> : <View style={{ height: 220, borderRadius: 22, backgroundColor: colors.sunk }} />}
      </View>
    );
  }
  const p = pack.data;
  const recipes = p.recipes ?? [];
  const minutes = recipes.map((r) => r.totalMinutes).filter((m): m is number => typeof m === 'number');
  const quickest = minutes.length === recipes.length && minutes.length > 0 ? Math.max(...minutes) : null;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: p.added ? 32 : 120 }}>
        <Thumbnail src={p.cover} style={{ height: HERO + insets.top * 0.4, width: '100%' }} />
        <View style={styles.body}>
          <View style={styles.eyebrowRow}>
            <Sello size={26} />
            <Text style={styles.eyebrow}>{t('packs.pack.eyebrow')}</Text>
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {p.title}
          </Text>
          {p.description ? <Text style={text.body}>{p.description}</Text> : null}
          <View style={styles.facts}>
            <Package size={15} color={colors.ink} strokeWidth={2.25} />
            <Text style={styles.fact}>{t('packs.recipeCount', { count: p.recipeCount })}</Text>
            {quickest !== null ? (
              <>
                <Text style={styles.dot}>·</Text>
                <Timer size={15} color={colors.ink} strokeWidth={2.25} />
                <Text style={styles.fact}>{t('packs.pack.upTo', { minutes: quickest })}</Text>
              </>
            ) : null}
            {p.updatedAt ? (
              <>
                <Text style={styles.dot}>·</Text>
                <Text style={[text.small, { color: colors.muted }]}>{t('packs.pack.updated', { when: formatDaysAgo(new Date(p.updatedAt), i18n.language).toLowerCase() })}</Text>
              </>
            ) : null}
          </View>

          {p.added ? (
            <View style={styles.state}>
              <View style={styles.tick}>
                <Check size={15} color={colors.onAction} strokeWidth={3} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[text.label, { fontSize: 14 }]}>{t('packs.pack.inLibrary')}</Text>
                <Text style={[text.small, { fontSize: 12, color: colors.muted }]}>
                  {p.hiddenCount
                    ? t('packs.pack.someHidden', { shown: p.recipeCount - p.hiddenCount, total: p.recipeCount, count: p.hiddenCount })
                    : t('packs.pack.allShown', { count: p.recipeCount })}
                </Text>
              </View>
              <Pressable onPress={() => setLeaving(true)} accessibilityRole="button" style={styles.leave}>
                <Text style={text.label}>{t('packs.pack.leave')}</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.note}>
            <Info size={13} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 2 }} />
            <Text style={[text.small, { flex: 1, fontSize: 12, lineHeight: 17, color: colors.muted }]}>{t(p.added ? 'packs.pack.syncAdded' : 'packs.pack.sync')}</Text>
          </View>

          <View style={styles.recipesHead}>
            <Text style={styles.section} accessibilityRole="header">
              {t('packs.pack.recipes')}
            </Text>
            <Text style={[text.small, { color: colors.muted }]}>{recipes.length}</Text>
          </View>
          <View style={{ gap: 4 }}>
            {recipes.map((recipe) => (
              <RecipeRow key={recipe.id} recipe={recipe} />
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.floating, { top: insets.top + 12 }]}>
        <BackButton />
      </View>

      {!p.added ? (
        <View style={[styles.actionBar, { paddingBottom: 12 }]}>
          <Button
            label={t('packs.pack.add', { recipes: t('packs.recipeCount', { count: p.recipeCount }) })}
            icon={Plus}
            busy={add.isPending}
            onPress={() => add.mutate([p.id])}
          />
          {add.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
        </View>
      ) : null}

      <LeaveSheet open={leaving} onClose={() => setLeaving(false)} pack={p} />
    </View>
  );
}

function BackButton() {
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t('common.back')} style={styles.round}>
      <ArrowLeft size={19} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

/** "Packs/Fila receta": a recipe of the pack; hidden ones are faded, with "Mostrar". */
function RecipeRow({ recipe }: { recipe: PackRecipe }) {
  const { t } = useTranslation();
  const show = useHidePackRecipe();
  const meta = [recipe.totalMinutes ? `${recipe.totalMinutes} min` : null, recipe.kcal ? `${recipe.kcal} kcal` : null].filter(Boolean).join(' · ');
  // "Mostrar" sits beside the row, not in it: a button can't hold another (on the web it's HTML).
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => router.push({ pathname: '/recetas/[id]', params: { id: recipe.id } })}
        accessibilityRole="button"
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.8 }]}>
        <View style={{ opacity: recipe.hidden ? 0.45 : 1 }}>
          <Thumbnail src={recipe.thumbnail} style={styles.rowPhoto} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={[styles.rowTitle, recipe.hidden && { color: colors.muted }]} numberOfLines={2}>
            {recipe.title}
          </Text>
          {meta ? <Text style={[text.small, { fontSize: 12, color: colors.muted }]}>{meta}</Text> : null}
        </View>
        {recipe.hidden ? null : <ChevronRight size={16} color={colors.muted} strokeWidth={2.25} />}
      </Pressable>
      {recipe.hidden ? (
        <Pressable onPress={() => show.mutate({ recipe: recipe.id, hidden: false })} disabled={show.isPending} accessibilityRole="button" style={styles.show}>
          <Text style={text.label}>{t('packs.pack.show')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** "Quitar pack (sheet)": what goes, what stays, and the meals from today on that lose a recipe. */
function LeaveSheet({ open, onClose, pack }: { open: boolean; onClose: () => void; pack: Pack }) {
  const { t, i18n } = useTranslation();
  const leave = useLeavePack();
  const onMenu = useOnMenu();
  const planned = (pack.recipes ?? [])
    .filter((r) => !r.hidden && onMenu.has(r.id))
    .map((r) => ({ title: r.title, date: onMenu.get(r.id)! }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const leaving = pack.recipeCount - pack.hiddenCount;

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.sheetTitle}>{t('packs.leave.title', { pack: pack.title })}</Text>
      <Text style={text.lead}>{t('packs.leave.lead', { count: leaving })}</Text>
      {planned.length ? (
        <View style={styles.warning}>
          <TriangleAlert size={17} color={colors.action} strokeWidth={2.25} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[text.label, { fontSize: 14 }]}>{t('packs.leave.planned', { count: planned.length })}</Text>
            {planned.map((m) => (
              <View key={m.title + m.date} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={[text.label, { width: 38 }]}>{capitalize(formatWeekday(m.date, i18n.language).slice(0, 3))}</Text>
                <Text style={[text.small, { flex: 1 }]}>{m.title}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      <View style={{ gap: 12, paddingTop: 4 }}>
        <Button label={t('packs.leave.confirm')} busy={leave.isPending} onPress={() => leave.mutate(pack.id, { onSuccess: onClose })} />
        <Button label={t('common.cancel')} tone="secondary" onPress={onClose} />
      </View>
      {leave.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
    </Sheet>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: {
    marginTop: -28,
    gap: 16,
    paddingTop: 22,
    paddingHorizontal: 20,
    backgroundColor: colors.bg,
    borderTopWidth: 2,
    borderColor: colors.ink,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30, color: colors.ink },
  facts: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  fact: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.ink },
  dot: { fontFamily: fonts.uiMedium, fontSize: 14, color: colors.muted },
  state: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingLeft: 14, paddingRight: 12, borderRadius: 18, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  tick: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  leave: { height: 36, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 6 },
  recipesHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6 },
  section: { fontFamily: fonts.display, fontSize: 20, lineHeight: 29, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowPhoto: { width: 56, height: 56, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  show: { height: 34, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  floating: { position: 'absolute', left: 16 },
  round: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  actionBar: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 6, paddingTop: 12, paddingHorizontal: 20, backgroundColor: colors.surface, borderTopWidth: 1.5, borderTopColor: colors.line },
  sheetTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  warning: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.tint },
});
