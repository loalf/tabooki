import { router } from 'expo-router';
import { Check, EyeOff, Info, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Recipe } from '@/api/library';
import { type ReportKind, useHidePackRecipe, useReportPackRecipe } from '@/api/packs';
import { useOnMenu } from '@/api/plan';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { formatWeekday } from '@/lib/format';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * "Ocultar receta (sheet)": a pack recipe out of the library, out of the suggestions, and off the
 * menu from today on. It stays out when the pack is updated, and comes back from the pack.
 */
export function HideSheet({ recipe, open, onClose }: { recipe: Recipe; open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const hide = useHidePackRecipe();
  const planned = useOnMenu().get(recipe.id!);

  const confirm = () =>
    hide.mutate(
      { recipe: recipe.id!, hidden: true },
      {
        onSuccess: () => {
          onClose();
          router.back();
          toast({ title: t('packs.hide.done'), icon: EyeOff });
        },
      },
    );

  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.title}>{t('packs.hide.title')}</Text>
      <Text style={text.lead}>{t('packs.hide.lead')}</Text>
      {planned ? (
        <View style={styles.warning}>
          <TriangleAlert size={17} color={colors.action} strokeWidth={2.25} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.label, { fontSize: 14 }]}>{t('packs.hide.planned', { day: formatWeekday(planned, i18n.language) })}</Text>
            <Text style={[text.small, { color: colors.muted }]}>{t('packs.hide.plannedHint')}</Text>
          </View>
        </View>
      ) : null}
      <View style={{ gap: 12, paddingTop: 4 }}>
        <Button label={t('packs.hide.confirm')} icon={EyeOff} busy={hide.isPending} onPress={confirm} />
        <Button label={t('common.cancel')} tone="secondary" onPress={onClose} />
      </View>
      {hide.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
    </Sheet>
  );
}

const KINDS: ReportKind[] = ['amount', 'ingredient', 'step', 'photo', 'other'];

/** "Avisar de un error (sheet)": households can't edit a pack recipe, so they tell Tabooki. */
export function ReportSheet({ recipe, open, onClose }: { recipe: Recipe; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const report = useReportPackRecipe();
  const [kind, setKind] = useState<ReportKind | null>(null);
  const [details, setDetails] = useState('');

  const close = () => {
    onClose();
    setKind(null);
    setDetails('');
    report.reset();
  };
  const send = () =>
    kind &&
    report.mutate(
      { recipe: recipe.id!, kind, text: details },
      {
        onSuccess: () => {
          close();
          toast({ title: t('packs.report.sent'), icon: Check, tone: 'success' });
        },
      },
    );

  return (
    <Sheet open={open} onClose={close} label={t('common.close')} footer={<Button label={t('packs.report.send')} busy={report.isPending} disabled={!kind} onPress={send} />}>
      <View style={{ gap: 2 }}>
        <Text style={styles.title}>{t('packs.report.title')}</Text>
        <Text style={[text.label, { color: colors.muted }]} numberOfLines={1}>
          {t('packs.report.in', { recipe: recipe.title })}
        </Text>
      </View>
      <View style={styles.chips}>
        {KINDS.map((k) => (
          <Chip key={k} label={t(`packs.report.kind.${k}`)} on={kind === k} onPress={() => setKind(kind === k ? null : k)} />
        ))}
      </View>
      <TextInput
        value={details}
        onChangeText={setDetails}
        placeholder={t('packs.report.placeholder')}
        placeholderTextColor={colors.muted}
        multiline
        maxLength={2000}
        style={styles.field}
        accessibilityLabel={t('packs.report.placeholder')}
      />
      <View style={styles.note}>
        <Info size={13} color={colors.muted} strokeWidth={2.25} style={{ marginTop: 2 }} />
        <Text style={[text.small, { flex: 1, fontSize: 12, lineHeight: 17, color: colors.muted }]}>{t('packs.report.note')}</Text>
      </View>
      {report.isError ? <Text style={[text.small, { color: colors.action }]}>{t('packs.error')}</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  warning: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, backgroundColor: colors.tint },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: {
    minHeight: 104,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    fontFamily: fonts.uiMedium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  note: { flexDirection: 'row', gap: 6 },
});
