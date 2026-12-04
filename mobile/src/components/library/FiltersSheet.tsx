import { Check, Heart, Info, Leaf, ListChecks, type LucideIcon, Plus, Sparkles, Timer } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Segmented } from '@/components/Segmented';
import { Sheet } from '@/components/Sheet';
import { ALLERGENS, type Allergen, chosenCount, type Filters, KCAL_MAX, NO_CHOICE, PROTEIN_MIN, SORTS, type Sort } from '@/lib/filters';
import { formatNumber } from '@/lib/format';
import { colors, fonts, text } from '@/theme';

/** Allergen chips shown before "+ N más". */
const FIRST_ALLERGENS = 6;

export type ShortcutCounts = { favorite: number; fits: number | null; quick: number; vegetarian: number; review: number };

/**
 * "v3 · Filtros (sheet)": every filter in one place. Each tap applies at once, so the button
 * below counts what you'd see ("Ver 7 de 24 recetas").
 */
export function FiltersSheet({
  open,
  onClose,
  filters,
  onChange,
  counts,
  allTags,
  packs,
  shown,
  total,
}: {
  open: boolean;
  onClose: () => void;
  filters: Filters;
  onChange: (next: Filters) => void;
  counts: ShortcutCounts;
  allTags: string[];
  /** The packs the library's recipes came from: "De dónde vienen" shows when there is one. */
  packs: { id: string; title: string }[];
  shown: number;
  total: number;
}) {
  const { t, i18n } = useTranslation();
  const [allAllergens, setAllAllergens] = useState(false);
  const chosen = chosenCount(filters);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onChange({ ...filters, [key]: value });
  const toggleIn = (key: 'without' | 'tags', value: string) => {
    const list = filters[key] as string[];
    onChange({ ...filters, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };
  const number = (n: number) => formatNumber(n, i18n.language);
  const allergens = allAllergens ? ALLERGENS : ALLERGENS.slice(0, FIRST_ALLERGENS);
  // Chosen ones stay visible even folded.
  const visibleAllergens = [...new Set([...allergens, ...filters.without])];
  const tags = [...filters.tags, ...allTags.filter((tag) => !filters.tags.includes(tag))];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={t('common.close')}
      footer={<Button label={t('library.filtersSheet.show', { shown: number(shown), total: number(total) })} icon={undefined} onPress={onClose} />}>
      <View style={styles.head}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={styles.title} accessibilityRole="header">
            {t('library.filters')}
          </Text>
          {chosen ? (
            <View style={styles.count}>
              <Text style={styles.countText}>{chosen}</Text>
            </View>
          ) : null}
        </View>
        {chosen ? (
          <Pressable onPress={() => onChange({ ...NO_CHOICE })} hitSlop={8} accessibilityRole="button">
            <Text style={[text.label, { fontSize: 14 }]}>{t('library.clear')}</Text>
          </Pressable>
        ) : null}
      </View>

      {packs.length ? (
        <Group label={t('library.filtersSheet.origin')}>
          <View style={styles.wrap}>
            {[{ id: 'own', title: t('library.filtersSheet.own') }, ...packs].map((o) => (
              <Chip key={o.id} label={o.title} on={filters.origin === o.id} onPress={() => set('origin', filters.origin === o.id ? null : o.id)} />
            ))}
          </View>
        </Group>
      ) : null}

      <Group label={t('library.filtersSheet.shortcuts')}>
        <View style={styles.tiles}>
          <Tile icon={Heart} label={t('library.favorites')} count={counts.favorite} on={filters.favorite} onPress={() => set('favorite', !filters.favorite)} />
          {counts.fits !== null ? <Tile icon={Sparkles} label={t('library.fitsShort')} count={counts.fits} on={filters.fits} onPress={() => set('fits', !filters.fits)} /> : null}
          <Tile icon={Timer} label={t('library.quick')} count={counts.quick} on={filters.quick} onPress={() => set('quick', !filters.quick)} />
          <Tile icon={Leaf} label={t('library.vegetarianPlural')} count={counts.vegetarian} on={filters.vegetarian} onPress={() => set('vegetarian', !filters.vegetarian)} />
          {counts.review > 0 || filters.review ? (
            <Tile icon={ListChecks} iconColor={colors.action} label={t('library.toReviewShort')} count={counts.review} on={filters.review} wide onPress={() => set('review', !filters.review)} />
          ) : null}
        </View>
      </Group>

      <Group label={t('library.filtersSheet.heavy')}>
        <Segmented
          label={t('library.filtersSheet.heavy')}
          value={filters.heavy}
          onChange={(v) => set('heavy', v)}
          options={[
            { value: null, label: t('library.filtersSheet.any') },
            { value: 'light', label: t('library.lightPlural') },
            { value: 'hearty', label: t('library.heartyPlural') },
          ]}
        />
      </Group>
      <Group label={t('library.more.kcal')}>
        <Segmented
          label={t('library.more.kcal')}
          value={filters.kcal}
          onChange={(v) => set('kcal', v)}
          options={[{ value: null, label: t('library.filtersSheet.any') }, ...KCAL_MAX.map((k) => ({ value: k, label: `≤ ${number(k)}` }))]}
        />
      </Group>
      <Group label={t('library.more.protein')}>
        <Segmented
          label={t('library.more.protein')}
          value={filters.protein}
          onChange={(v) => set('protein', v)}
          options={[{ value: null, label: t('library.filtersSheet.any') }, ...PROTEIN_MIN.map((g) => ({ value: g, label: `≥ ${number(g)} g` }))]}
        />
      </Group>
      <Group label={t('library.more.spice')}>
        <Segmented
          label={t('library.more.spice')}
          value={filters.spice}
          onChange={(v) => set('spice', v)}
          options={[
            { value: null, label: t('library.filtersSheet.spiceAny') },
            { value: 'none', label: t('library.more.spice_none') },
            { value: 'hot', label: t('library.more.spice_hot') },
          ]}
        />
      </Group>

      <Group label={t('library.more.without')}>
        <View style={styles.wrap}>
          {visibleAllergens.map((allergen: Allergen) => (
            <Chip key={allergen} label={t(`recipe.allergen.${allergen}`)} on={filters.without.includes(allergen)} onPress={() => toggleIn('without', allergen)} />
          ))}
          {!allAllergens && ALLERGENS.length > FIRST_ALLERGENS ? (
            <Chip label={t('library.filtersSheet.more', { count: ALLERGENS.length - FIRST_ALLERGENS })} icon={Plus} onPress={() => setAllAllergens(true)} />
          ) : null}
        </View>
        <View style={styles.note}>
          <Info size={13} color={colors.muted} strokeWidth={2.25} />
          <Text style={[text.small, { color: colors.muted, flex: 1 }]}>{t('library.filtersSheet.allergensNote')}</Text>
        </View>
      </Group>

      {tags.length ? (
        <Group label={t('library.tags')}>
          <View style={styles.wrap}>
            {tags.map((tag) => (
              <Chip key={tag} label={tag} on={filters.tags.includes(tag)} onPress={() => toggleIn('tags', tag)} />
            ))}
          </View>
        </Group>
      ) : null}
    </Sheet>
  );
}

/** "Recientes ↕": how "Todas" is ordered. */
export function SortSheet({ open, onClose, sort, onChange }: { open: boolean; onClose: () => void; sort: Sort; onChange: (sort: Sort) => void }) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.title} accessibilityRole="header">
        {t('library.sort.label')}
      </Text>
      <View style={styles.sortList}>
        {SORTS.map((s, i) => (
          <Pressable
            key={s}
            onPress={() => {
              onChange(s);
              onClose();
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: s === sort }}
            style={[styles.sortRow, i < SORTS.length - 1 && styles.divider]}>
            <Text style={[text.body, { flex: 1, fontFamily: fonts.uiBold }]}>{t(`library.sort.${s}`)}</Text>
            {s === sort ? <Check size={18} color={colors.action} strokeWidth={2.75} /> : null}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }} accessibilityLabel={label}>
      <Text style={styles.eyebrow}>{label}</Text>
      {children}
    </View>
  );
}

function Tile({
  icon: Icon,
  iconColor = colors.ink,
  label,
  count,
  on,
  wide = false,
  onPress,
}: {
  icon: LucideIcon;
  iconColor?: string;
  label: string;
  count: number;
  on: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.tile, wide && { width: '100%' }, on && styles.tileOn]}>
      {wide ? (
        <Icon size={17} color={iconColor} strokeWidth={2.25} />
      ) : (
        <View style={styles.tileIcon}>
          <Icon size={17} color={iconColor} strokeWidth={2.25} />
        </View>
      )}
      <Text style={[text.label, { fontSize: 14, flex: 1 }]} numberOfLines={1}>
        {label}
      </Text>
      {on ? <Check size={16} color={colors.action} strokeWidth={2.75} /> : <Text style={styles.tileCount}>{count}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 34, color: colors.ink },
  count: { minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 7, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, color: colors.onAction },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48.4%',
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
  },
  tileOn: { borderColor: colors.ink, borderWidth: 2, backgroundColor: colors.tint },
  tileIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  tileCount: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  sortList: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  sortRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16 },
  divider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
});
