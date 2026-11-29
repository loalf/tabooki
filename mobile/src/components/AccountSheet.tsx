import { type Href, router, useFocusEffect } from 'expo-router';
import { Carrot, ChevronRight, HeartHandshake, KeyRound, Languages, LogOut, type LucideIcon, ReceiptText, UserPlus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { signOut } from '@/api/auth';
import { formatUsd, useCosts } from '@/api/costs';
import { useIngredients } from '@/api/ingredients';
import { useMe, useUpdateMe } from '@/api/me';
import { type TasteRules, useTasteProfile } from '@/api/taste';
import { Avatar } from '@/components/Avatar';
import { InviteSheet } from '@/components/InviteSheet';
import { PasswordSheet } from '@/components/PasswordSheet';
import { Sheet } from '@/components/Sheet';
import { LOCALES, type Locale } from '@/i18n';
import { formatNames } from '@/lib/format';
import { ruleLines } from '@/lib/taste';
import { colors, fonts, tappable } from '@/theme';

// "← Cuenta" on a screen opened from the sheet goes back to Hoy with the sheet open again.
let reopen = false;

export function backToAccount() {
  reopen = true;
  router.back();
}

/** On Hoy: opens the sheet again when coming back from one of its screens with "← Cuenta". */
export function useReopenAccount(open: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (!reopen) return;
      reopen = false;
      open();
    }, [open]),
  );
}

/**
 * "v3 · Cuenta (sheet)", from the avatar on Hoy: who you are, your household with its members and
 * "Invitar", the language, the household's settings, the password, and signing out.
 */
export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  const updateMe = useUpdateMe();
  const [leaving, setLeaving] = useState(false);
  const taste = useTasteProfile();
  const ingredients = useIngredients();
  const costs = useCosts();
  const ingredientCount = (ingredients.data ?? []).filter((i) => (i.recipeCount ?? 0) > 0).length;
  const rules = taste.data?.rules as TasteRules | undefined;
  // "Sin marisco · cenas ligeras · …": the first few rules, as a reminder of what's there.
  const tasteText = rules
    ? ruleLines(rules, null, t, i18n.language)
        .slice(0, 3)
        .map((line, i) => (i ? line.text.charAt(0).toLocaleLowerCase(i18n.language) + line.text.slice(1) : line.text))
        .join(' · ') || t('taste.noRules')
    : t('taste.settingsHint');
  const [password, setPassword] = useState(false);
  const [invite, setInvite] = useState(false);
  // One sheet at a time: iOS won't present a modal while another is going away.
  const after = (open: () => void) => {
    onClose();
    setTimeout(open, 350);
  };
  const openPassword = () => after(() => setPassword(true));
  const members = me?.members ?? [];
  const go = (href: Href) => {
    onClose();
    router.push(href);
  };

  const changeLocale = (locale: Locale) => {
    void i18n.changeLanguage(locale);
    updateMe.mutate({ locale });
  };

  return (
    <>
      <PasswordSheet open={password} onClose={() => setPassword(false)} />
      <InviteSheet open={invite} onClose={() => setInvite(false)} />
      <Sheet open={open} onClose={onClose} label={t('common.close')}>
        {me ? (
          <>
            <View style={styles.me}>
              <Avatar name={me.displayName || me.email} size={52} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {me.displayName}
                </Text>
                <Text style={styles.email} numberOfLines={1}>
                  {me.google ? t('account.withGoogle', { email: me.email }) : me.email}
                </Text>
              </View>
            </View>

            <View style={[styles.card, { gap: 12 }]}>
              <View>
                <Text style={styles.eyebrow}>{t('account.household')}</Text>
                <Text style={styles.household}>
                  {me.householdName} · {t('today.servings', { count: me.defaultServings })}
                </Text>
              </View>
              <View style={styles.membersRow}>
                <View style={styles.faces}>
                  {members.slice(0, 4).map((member, index) => (
                    <View key={member.id ?? index} style={index > 0 ? { marginLeft: -10 } : null}>
                      <Avatar name={member.displayName ?? ''} size={36} />
                    </View>
                  ))}
                </View>
                <Text style={styles.memberNames} numberOfLines={2}>
                  {formatNames(
                    members.map((m) => m.displayName ?? ''),
                    i18n.language,
                  )}
                </Text>
                <Pressable onPress={() => after(() => setInvite(true))} accessibilityRole="button" style={({ pressed }) => [styles.invite, pressed && styles.invitePressed]}>
                  <UserPlus size={17} color={colors.onAction} strokeWidth={2.25} />
                  <Text style={styles.inviteText}>{t('account.invite')}</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.language}>
              <View style={styles.languageLabel}>
                <Languages size={18} color={colors.ink} strokeWidth={2.1} />
                <Text style={styles.languageText}>{t('account.language')}</Text>
              </View>
              <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={t('account.language')}>
                {LOCALES.map((locale) => {
                  const on = (updateMe.variables?.locale ?? me.locale) === locale;
                  return (
                    <Pressable key={locale} onPress={() => !on && changeLocale(locale)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.option, on && styles.optionOn]}>
                      <Text style={[styles.optionText, on && { color: colors.ink }]}>{t(`languages.${locale}`)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.group}>
              <Row icon={HeartHandshake} title={t('taste.title')} subtitle={tasteText} onPress={() => go('/gustos')} />
              <View style={styles.rowDivider} />
              <Row icon={Carrot} title={t('ingredients.title')} subtitle={ingredients.data ? t('account.ingredientsSub', { count: ingredientCount }) : undefined} onPress={() => go('/ingredientes')} />
              <View style={styles.rowDivider} />
              <Row
                icon={ReceiptText}
                title={t('costs.title')}
                subtitle={costs.data?.thisMonth ? t('costs.v3.thisMonthShort', { amount: formatUsd(costs.data.thisMonth.usd, i18n.language) }) : undefined}
                onPress={() => go('/costes')}
              />
            </View>

            <View style={styles.group}>
              <Row
                icon={KeyRound}
                title={t('password.change.title')}
                subtitle={me.hasPassword ? undefined : t('account.passwordAdd')}
                action={me.hasPassword ? t('password.change.open') : t('password.add.open')}
                onPress={openPassword}
              />
            </View>
          </>
        ) : null}

        <Pressable
          style={styles.signOut}
          disabled={leaving}
          accessibilityRole="button"
          onPress={async () => {
            setLeaving(true);
            onClose();
            await signOut();
          }}>
          <LogOut size={16} color={colors.muted} strokeWidth={2.25} />
          <Text style={styles.signOutText}>{t('account.signOut')}</Text>
        </Pressable>
      </Sheet>
    </>
  );
}

/** A row of the settings group: icon in a cream square, what it is and what it says now, a chevron. */
function Row({ icon: Icon, title, subtitle, action, onPress }: { icon: LucideIcon; title: string; subtitle?: string; action?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.sunk }]}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle].filter(Boolean).join(', ')}>
      <View style={styles.rowIcon}>
        <Icon size={20} color={colors.ink} strokeWidth={2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {action ? <Text style={styles.rowAction}>{action}</Text> : <ChevronRight size={19} color={colors.ink} strokeWidth={2.25} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 14 },
  rowDivider: { height: 1, backgroundColor: colors.line },
  rowIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.sunk, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  rowAction: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.action },
  rowSub: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: fonts.display, fontSize: 22, lineHeight: 32, color: colors.ink },
  email: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  card: { padding: 14, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  household: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink },
  membersRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  faces: { flexDirection: 'row' },
  memberNames: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.ink },
  invite: { ...tappable(2), flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.action },
  invitePressed: { transform: [{ translateY: 2 }], boxShadow: 'none' },
  inviteText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.onAction },
  language: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  languageLabel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  languageText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink },
  segment: { flexDirection: 'row', gap: 2, padding: 3, backgroundColor: colors.sunk, borderRadius: 12 },
  option: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1.5, borderColor: 'transparent' },
  optionOn: { backgroundColor: colors.surface, borderColor: colors.ink },
  optionText: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.muted },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, alignSelf: 'flex-start' },
  signOutText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.muted },
});
