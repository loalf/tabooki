import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Copy, Hourglass, Link2, Mail, Send, Share } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Share as NativeShare, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '@/api/client';
import { type HouseholdInvite, useCancelInvite, useCurrentInvite, useEmailInvite, useInvites, useMarkShared } from '@/api/household';
import { useMe } from '@/api/me';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { formatDayShort, formatDaysAgo } from '@/lib/format';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * "v3 · Invitar (sheet)", from "Invitar" in the account sheet: a link to copy or share, or an
 * invite by email, and the ones still pending. A link that was copied or shared moves to
 * "Pendientes" and the sheet shows a new one the next time it opens.
 */
export function InviteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const current = useCurrentInvite(open);
  const invites = useInvites(open);
  const markShared = useMarkShared();
  const emailInvite = useEmailInvite();
  const cancel = useCancelInvite();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);

  const close = () => {
    // A link that went out is pending now: next time, a new one.
    queryClient.removeQueries({ queryKey: ['invites', 'current'] });
    setEmail('');
    setEmailError(null);
    onClose();
  };

  const invite = current.data;
  const shared = () => invite && markShared.mutate(invite.id);
  const copy = async () => {
    if (!invite) return;
    await Clipboard.setStringAsync(invite.url);
    shared();
    toast({ title: t('invite.copied'), tone: 'success' });
  };
  const share = async () => {
    if (!invite) return;
    const message = t('invite.shareMessage', { household: me?.householdName ?? '', url: invite.url });
    try {
      const result = await NativeShare.share({ message, url: invite.url });
      if (result.action !== NativeShare.dismissedAction) shared();
    } catch {
      // No share sheet (a desktop browser): copying does the job.
      await copy();
    }
  };
  const send = () => {
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) return setEmailError(t('invite.emailInvalid'));
    setEmailError(null);
    emailInvite.mutate(address, {
      onSuccess: () => {
        setEmail('');
        toast({ title: t('invite.sent', { email: address }), tone: 'success' });
      },
      onError: (error) => setEmailError(error instanceof ApiError && error.status === 429 ? t('invite.tooMany') : error instanceof ApiError && error.status === 422 ? t('invite.emailInvalid') : t('invite.error')),
    });
  };

  const pending = (invites.data ?? []).filter((i) => i.shared);

  return (
    <Sheet open={open} onClose={close} label={t('common.close')}>
      <View style={{ gap: 6 }}>
        <Text style={styles.title}>{t('invite.title')}</Text>
        <Text style={text.lead}>{t('invite.lead')}</Text>
      </View>

      <View style={styles.card}>
        <View style={styles.link}>
          <Link2 size={18} color={colors.ink} strokeWidth={2.1} />
          {invite ? (
            <Text style={styles.linkText} numberOfLines={1} selectable>
              {invite.url.replace(/^https?:\/\//, '')}
            </Text>
          ) : (
            <View style={{ flex: 1, alignItems: 'flex-start' }}>
              <ActivityIndicator color={colors.muted} />
            </View>
          )}
          <Pressable onPress={copy} disabled={!invite} hitSlop={8} accessibilityRole="button" style={styles.copy}>
            <Copy size={16} color={colors.action} strokeWidth={2.25} />
            <Text style={styles.copyText}>{t('invite.copy')}</Text>
          </Pressable>
        </View>
        <Button label={t('invite.share')} icon={Share} onPress={share} disabled={!invite} />
        <View style={styles.rule}>
          <Hourglass size={14} color={colors.muted} strokeWidth={2.1} />
          <Text style={styles.ruleText}>{t('invite.rule')}</Text>
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <View style={[styles.email, emailError ? { borderColor: colors.action } : null]}>
          <Mail size={18} color={colors.muted} strokeWidth={2.1} />
          <TextInput
            style={styles.emailInput}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setEmailError(null);
            }}
            placeholder={t('invite.emailPlaceholder')}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={send}
          />
          <Pressable onPress={send} disabled={emailInvite.isPending || email.trim() === ''} accessibilityRole="button" style={styles.send}>
            {emailInvite.isPending ? <ActivityIndicator color={colors.ink} /> : <Text style={styles.sendText}>{t('invite.send')}</Text>}
          </Pressable>
        </View>
        {emailError ? <Text style={styles.error}>{emailError}</Text> : null}
      </View>

      {pending.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.eyebrow}>{t('invite.pending')}</Text>
          <View style={styles.group}>
            {pending.map((item, index) => (
              <PendingRow
                key={item.id}
                invite={item}
                first={index === 0}
                subtitle={t('invite.when', {
                  ago: formatDaysAgo(new Date(item.createdAt ?? Date.now()), i18n.language),
                  date: formatDayShort(new Date(item.expiresAt ?? Date.now()), i18n.language),
                })}
                onCancel={() =>
                  cancel.mutate(item.id, {
                    onSuccess: () => toast({ title: t('invite.cancelled') }),
                    onError: () => toast({ title: t('invite.error'), tone: 'error' }),
                  })
                }
              />
            ))}
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

function PendingRow({ invite, first, subtitle, onCancel }: { invite: HouseholdInvite; first: boolean; subtitle: string; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.row, !first && styles.rowDivider]}>
      <Send size={18} color={colors.ink} strokeWidth={2.1} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {invite.email ?? t('invite.sharedLink')}
        </Text>
        <Text style={styles.rowSub}>{subtitle}</Text>
      </View>
      <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${t('invite.cancel')}: ${invite.email ?? t('invite.sharedLink')}`}>
        <Text style={styles.rowAction}>{t('invite.cancel')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink },
  card: { gap: 12, padding: 14, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, borderRadius: 22 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: colors.sunk, borderRadius: 14 },
  linkText: { flex: 1, fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  copyText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.action },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  email: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, height: 56, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  emailInput: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  send: { paddingHorizontal: 14, height: 42, minWidth: 72, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunk, borderRadius: 12 },
  sendText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  error: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.action },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  group: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  rowSub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  rowAction: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.action },
});
