import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, CircleAlert, Mail, MailCheck, RotateCw, Send } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestPasswordReset, SignInError } from '@/api/auth';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { TextField } from '@/components/TextField';
import { colors, text } from '@/theme';

/**
 * "v3 · Contraseña olvidada": the emailed link opens the web app to choose a new password.
 * Once sent, the button turns into "Enviar otro enlace", below the note that says where to look.
 */
export default function ForgotPassword() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignInError['reason'] | null>(null);

  async function send() {
    const address = email.trim();
    if (address === '') return;
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(address);
      setSentTo(address);
    } catch (e) {
      setError(e instanceof SignInError ? e.reason : 'network');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="link" onPress={() => router.back()} style={styles.back} hitSlop={8}>
            <ArrowLeft size={18} color={colors.ink} strokeWidth={2.25} />
            <Text style={[text.label, { fontSize: 14 }]}>{t('forgot.back')}</Text>
          </Pressable>

          <Text style={text.title}>{t('forgot.title')}</Text>
          <Text style={text.lead}>{t('forgot.lead')}</Text>

          <TextField
            label={t('signIn.email')}
            icon={Mail}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setSentTo(null);
              setError(null);
            }}
            placeholder="ana@ejemplo.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={send}
            invalid={error === 'credentials'}
          />

          {sentTo !== null ? (
            <Notice icon={MailCheck} title={t('forgot.sent.title')}>
              {t('forgot.sent.detail', { email: sentTo })}
            </Notice>
          ) : null}
          {error ? (
            <Notice icon={CircleAlert} title={t(`forgot.error.${error === 'credentials' ? 'email' : error}.title`)}>
              {t(`forgot.error.${error === 'credentials' ? 'email' : error}.detail`)}
            </Notice>
          ) : null}

          <View style={styles.spacer} />
          {sentTo !== null ? (
            <Button label={t('forgot.again')} tone="secondary" icon={RotateCw} busy={busy} onPress={send} />
          ) : (
            <Button label={t('forgot.send')} icon={Send} busy={busy} onPress={send} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, gap: 20, paddingTop: 8, paddingHorizontal: 24, paddingBottom: 40 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, alignSelf: 'flex-start' },
  spacer: { flex: 1 },
});
