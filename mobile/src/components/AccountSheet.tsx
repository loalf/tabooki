import { Languages, LogOut } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { signOut } from '@/api/auth';
import { useMe, useUpdateMe } from '@/api/me';
import { Avatar } from '@/components/Avatar';
import { Sheet } from '@/components/Sheet';
import { LOCALES, type Locale } from '@/i18n';
import { colors, fonts } from '@/theme';

/**
 * "v3 · Cuenta (sheet)", from the avatar on Hoy: who you are, your household, the language, and
 * signing out. Members and "Invitar" wait for household invites in the API; the rows for Gustos,
 * Ingredientes, Costes, saving from the phone and the password come with their screens.
 */
export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  const updateMe = useUpdateMe();
  const [leaving, setLeaving] = useState(false);

  const changeLocale = (locale: Locale) => {
    void i18n.changeLanguage(locale);
    updateMe.mutate({ locale });
  };

  return (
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

          <View style={styles.card}>
            <Text style={styles.eyebrow}>{t('account.household')}</Text>
            <Text style={styles.household}>
              {me.householdName} · {t('today.servings', { count: me.defaultServings })}
            </Text>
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
                  <Pressable
                    key={locale}
                    onPress={() => !on && changeLocale(locale)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[styles.option, on && styles.optionOn]}>
                    <Text style={[styles.optionText, on && { color: colors.ink }]}>{t(`languages.${locale}`)}</Text>
                  </Pressable>
                );
              })}
            </View>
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
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: fonts.display, fontSize: 22, lineHeight: 32, color: colors.ink },
  email: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.muted },
  card: { padding: 14, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  household: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 22, color: colors.ink },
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
