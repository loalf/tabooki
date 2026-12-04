import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { AlertCircle, ChevronRight, ClipboardCheck, ClipboardPaste, Link2, Package, RotateCw, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Platform as OS, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  DUPLICATE_LINK,
  hostOf,
  IN_PACK_LINK,
  INVALID_LINK,
  isWorking,
  platformLabel,
  type Source,
  useDeleteSource,
  useExtractSource,
  useInbox,
  useSaveLink,
  ValidationError,
} from '@/api/library';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { Thumbnail } from '@/components/Thumbnail';
import { colors, fonts, text } from '@/theme';

import { PlatformIcon } from './bits';

/**
 * "Importando" in "v3 · Recetas": saved links that aren't recipes yet, in one line. It opens the
 * "Añadir una receta" sheet, where they are.
 */
export function InboxBanner({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const { data: sources = [] } = useInbox();
  if (!sources.length) return null;
  const working = sources.filter(isWorking).length;
  const stuck = sources.filter((s) => s.status === 'needs_input' || s.status === 'failed').length;
  const parts = [
    working ? t('library.inbox.bannerWorking', { count: working }) : null,
    stuck ? t('library.inbox.bannerStuck', { count: stuck }) : null,
  ].filter(Boolean);

  return (
    <Pressable style={styles.banner} onPress={onOpen} accessibilityRole="button">
      <View style={{ width: 18 + 30 * Math.min(sources.length, 2) - (sources.length > 1 ? 18 : 0), height: 30 }}>
        {sources.slice(0, 2).map((s, i) => (
          <Thumbnail key={s.id} src={s.thumbnail} style={[styles.bannerThumb, { left: i * 18 }]} />
        ))}
      </View>
      <Text style={[text.label, { flex: 1 }]} numberOfLines={1}>
        {parts.length ? parts.join(' · ') : t('library.inbox.bannerSaved', { count: sources.length })}
      </Text>
      {working ? <ActivityIndicator size="small" color={colors.action} /> : null}
      <ChevronRight size={16} color={colors.ink} strokeWidth={2.25} />
    </Pressable>
  );
}

/**
 * "v3 · Añadir receta (sheet)": save the link you just copied with one tap, or type one. Below,
 * how the last ones are doing (being extracted, or waiting for a hand). Writing a recipe by hand
 * and sharing from other apps come with their screens.
 */
export function AddRecipeSheet({ open, onClose, initialText }: { open: boolean; onClose: () => void; initialText?: string }) {
  const { t } = useTranslation();
  const { data: sources = [] } = useInbox();
  return (
    <Sheet open={open} onClose={onClose} label={t('common.close')}>
      <Text style={styles.sheetTitle} accessibilityRole="header">
        {t('library.add.title')}
      </Text>
      {open ? <SaveLink initialText={initialText} onClose={onClose} /> : null}
      <Pressable
        onPress={() => {
          onClose();
          router.push('/recetas/packs');
        }}
        accessibilityRole="button"
        style={({ pressed }) => [styles.list, styles.packRow, pressed && { opacity: 0.8 }]}>
        <View style={styles.packLead}>
          <Package size={18} color={colors.ink} strokeWidth={2.25} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[text.label, { fontSize: 14 }]}>{t('library.add.pack')}</Text>
          <Text style={[text.small, { fontSize: 12, color: colors.muted }]}>{t('library.add.packHint')}</Text>
        </View>
        <ChevronRight size={16} color={colors.ink} strokeWidth={2.25} />
      </Pressable>
      {sources.length ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.eyebrow}>{t('library.inbox.title')}</Text>
          <View style={styles.list}>
            {sources.map((source, i) => (
              <SourceRow key={source.id} source={source} last={i === sources.length - 1} />
            ))}
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

/** A copied link, when there is one. On iOS only whether it's a link (no paste prompt until asked). */
function useClipboardLink(): { url: string | null; known: boolean } | null {
  const [found, setFound] = useState<{ url: string | null; known: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    const look = async () => {
      if (OS.OS === 'ios') {
        if (await Clipboard.hasUrlAsync()) alive && setFound({ url: null, known: false });
        return;
      }
      const copied = (await Clipboard.getStringAsync()).trim();
      if (/^https?:\/\/\S+$/i.test(copied)) alive && setFound({ url: copied, known: true });
    };
    look().catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return found;
}

function SaveLink({ initialText, onClose }: { initialText?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useSaveLink();
  const copied = useClipboardLink();
  const [url, setUrl] = useState(initialText ?? '');
  const [savedCopied, setSavedCopied] = useState(false);

  const submit = (value: string, fromClipboard = false) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    save.mutate(trimmed, {
      onSuccess: () => {
        if (fromClipboard) setSavedCopied(true);
        else setUrl('');
      },
    });
  };
  const saveCopied = async () => {
    const link = copied?.url ?? (await Clipboard.getUrlAsync()) ?? (await Clipboard.getStringAsync());
    if (link) submit(link, true);
  };
  const paste = async () => setUrl((await Clipboard.getStringAsync()).trim());

  const violation = save.error instanceof ValidationError ? save.error.violations[0] : undefined;
  const code = violation?.code;
  // "Ya la tienes": one of the household's packs has this recipe already; open it instead.
  const inPack = code === IN_PACK_LINK && violation?.payload?.recipe ? violation.payload : null;
  const error = save.error && !inPack
    ? code === DUPLICATE_LINK
      ? t('library.save.duplicate')
      : code === INVALID_LINK || save.error instanceof ValidationError
        ? t('library.save.invalid')
        : t('library.save.error')
    : null;

  return (
    <View style={{ gap: 12 }}>
      {copied && !savedCopied ? (
        <View style={styles.copied}>
          <View style={styles.copiedHead}>
            <View style={styles.copiedIcon}>
              <Link2 size={20} color={colors.action} strokeWidth={2.25} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>{t('library.add.inClipboard')}</Text>
              <Text style={text.label} numberOfLines={1}>
                {copied.url ? copied.url.replace(/^https?:\/\/(www\.)?/, '') : t('library.add.aLink')}
              </Text>
            </View>
          </View>
          <Button label={t('library.add.saveCopied')} icon={ClipboardCheck} busy={save.isPending} onPress={() => void saveCopied()} />
        </View>
      ) : null}
      <View style={styles.inputRow}>
        <Link2 size={18} color={colors.muted} strokeWidth={2.25} />
        <TextInput
          value={url}
          onChangeText={(value) => {
            setUrl(value);
            if (save.isError) save.reset();
          }}
          placeholder={copied && !savedCopied ? t('library.add.orType') : t('library.add.type')}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={() => submit(url)}
          style={styles.input}
          accessibilityLabel={t('library.save.label')}
        />
        {url.trim() ? (
          <Pressable onPress={() => submit(url)} style={styles.inlineButton} accessibilityRole="button" disabled={save.isPending}>
            {save.isPending ? <ActivityIndicator size="small" color={colors.ink} /> : <Text style={text.label}>{t('library.save.submit')}</Text>}
          </Pressable>
        ) : (
          <Pressable onPress={() => void paste()} style={styles.inlineButton} accessibilityRole="button">
            <Text style={text.label}>{t('library.add.paste')}</Text>
          </Pressable>
        )}
      </View>
      {inPack ? (
        <View style={styles.inPack} accessibilityLiveRegion="polite">
          <Text style={[text.label, { flex: 1, fontSize: 14 }]}>{t('library.save.inPack', { pack: inPack.pack?.title ?? '' })}</Text>
          <Pressable
            onPress={() => {
              onClose();
              router.push({ pathname: '/recetas/[id]', params: { id: inPack.recipe! } });
            }}
            accessibilityRole="button"
            style={styles.inlineButton}>
            <Text style={text.label}>{t('library.save.openIt')}</Text>
          </Pressable>
        </View>
      ) : null}
      {error || save.isSuccess ? (
        <Text style={[text.small, { color: error ? colors.action : colors.muted }]} accessibilityLiveRegion="polite">
          {error ?? t('library.save.saved')}
        </Text>
      ) : null}
    </View>
  );
}

/** A saved link: being extracted, or stuck (paste the recipe's text, try again, or delete it). */
function SourceRow({ source, last }: { source: Source; last: boolean }) {
  const { t } = useTranslation();
  const remove = useDeleteSource();
  const extract = useExtractSource();
  const [confirming, setConfirming] = useState(false);
  const [pasting, setPasting] = useState(source.status === 'needs_input');
  const [pasted, setPasted] = useState('');
  const working = isWorking(source) || extract.isPending;
  const stuck = source.status === 'needs_input' || source.status === 'failed';

  // A second tap within a few seconds confirms the delete.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  return (
    <View style={[styles.row, !last && styles.rowDivider, remove.isPending && { opacity: 0.5 }]}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Pressable onPress={() => source.url && Linking.openURL(source.url)} accessibilityRole="link">
          <Thumbnail src={source.thumbnail} style={styles.rowThumb} />
        </Pressable>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[text.label, { fontSize: 14 }]} numberOfLines={2}>
            {source.title ?? (source.metadataFetchedAt ? hostOf(source.url) : t('library.inbox.loadingPreview'))}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <PlatformIcon platform={source.platform} />
            <Text style={styles.meta}>{platformLabel(source.platform, source.url)}</Text>
          </View>
          {working ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActivityIndicator size="small" color={colors.action} />
              <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>
                {source.status === 'extracting' ? t('library.inbox.extracting') : t('library.inbox.queued')}
              </Text>
            </View>
          ) : stuck ? (
            <Text style={[styles.meta, { color: colors.action, fontFamily: fonts.uiBold }]}>
              {source.status === 'needs_input' ? t('library.inbox.needsInput') : t('library.inbox.failed')}
            </Text>
          ) : null}
        </View>
        <SmallAction
          icon={Trash2}
          label={confirming ? t('common.confirmDelete') : undefined}
          accessibilityLabel={t('library.inbox.delete')}
          danger={confirming}
          onPress={() => (confirming ? remove.mutate(source.id!) : setConfirming(true))}
        />
      </View>

      {stuck && source.statusMessage ? (
        <View style={styles.message}>
          <AlertCircle size={15} color={colors.action} strokeWidth={2.25} />
          <Text style={[text.small, { flex: 1 }]}>{source.statusMessage}</Text>
        </View>
      ) : null}

      {pasting && !working ? (
        <View style={{ gap: 8 }}>
          <Text style={text.label}>{t('library.inbox.pasteLabel')}</Text>
          <TextInput
            value={pasted}
            onChangeText={setPasted}
            multiline
            placeholder={t('library.inbox.pastePlaceholder')}
            placeholderTextColor={colors.muted}
            style={styles.textarea}
            textAlignVertical="top"
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('library.inbox.extractText')}
              height={40}
              disabled={!pasted.trim()}
              busy={extract.isPending}
              onPress={() => extract.mutate({ id: source.id!, text: pasted.trim() }, { onSuccess: () => setPasted('') })}
            />
            <Button label={t('common.cancel')} tone="secondary" height={40} onPress={() => setPasting(false)} />
          </View>
        </View>
      ) : null}

      {stuck && !working && !pasting ? (
        <View style={styles.actions}>
          {source.status === 'needs_input' || source.status === 'failed' ? (
            <SmallAction icon={ClipboardPaste} label={t('library.inbox.pasteText')} onPress={() => setPasting(true)} />
          ) : null}
          {source.status === 'failed' ? <SmallAction icon={RotateCw} label={t('library.inbox.retry')} onPress={() => extract.mutate({ id: source.id! })} /> : null}
        </View>
      ) : source.status === 'pending' && !working ? (
        <View style={styles.actions}>
          <SmallAction icon={RotateCw} label={t('library.inbox.extract')} onPress={() => extract.mutate({ id: source.id! })} />
        </View>
      ) : null}
    </View>
  );
}

function SmallAction({
  icon: Icon,
  label,
  onPress,
  danger,
  accessibilityLabel,
}: {
  icon: typeof Trash2;
  label?: string;
  onPress: () => void;
  danger?: boolean;
  accessibilityLabel?: string;
}) {
  const color = danger ? colors.onAction : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[styles.smallAction, danger && { backgroundColor: colors.action, borderColor: colors.ink }]}>
      <Icon size={15} color={color} strokeWidth={2.25} />
      {label ? <Text style={[text.label, { color }]}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 10, backgroundColor: colors.tint, borderRadius: 14 },
  bannerThumb: { position: 'absolute', top: 0, width: 30, height: 30, borderRadius: 9, borderWidth: 2, borderColor: colors.surface },
  sheetTitle: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  copied: {
    gap: 12,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 20,
  },
  copiedHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copiedIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  inputRow: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 6,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
  },
  input: { flex: 1, height: '100%', fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, padding: 0 },
  inlineButton: { height: 38, paddingHorizontal: 14, borderRadius: 11, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  list: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  packLead: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  inPack: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: colors.tint },
  row: { gap: 10, padding: 12 },
  rowDivider: { borderBottomWidth: 1.5, borderBottomColor: colors.line },
  rowThumb: { width: 56, height: 56, borderRadius: 12, borderWidth: 1.5, borderColor: colors.ink },
  meta: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  message: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.sunk },
  textarea: {
    minHeight: 110,
    padding: 12,
    fontFamily: fonts.uiMedium,
    fontSize: 14,
    color: colors.ink,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: 14,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  smallAction: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
