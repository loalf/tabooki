import { router, useLocalSearchParams } from 'expo-router';
import { CircleAlert, Lock, RotateCw, Save } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { signOut } from '@/api/auth';
import { MIN_PASSWORD_LENGTH, useResetPassword } from '@/api/password';
import { useSession } from '@/auth/session';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { TextField } from '@/components/TextField';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * /reset-password?token=…, the link in the "forgot password" email. Laid out like "v3 · Contraseña
 * olvidada". Once saved every device is signed out, this one too, and it goes to sign-in.
 */
export default function ResetPassword() {
  const { t } = useTranslation();
  const { token = '' } = useLocalSearchParams<{ token?: string }>();
  const { status } = useSession();
  const reset = useResetPassword();
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [mismatch, setMismatch] = useState(false);

  function save() {
    if (password === '' || repeat === '') return;
    if (password !== repeat) return setMismatch(true);
    setMismatch(false);
    reset.mutate(
      { token, password },
      {
        onSuccess: async () => {
          if (status === 'signed-in') await signOut();
          toast({ title: t('password.reset.done'), tone: 'success' });
          router.replace('/sign-in');
        },
      },
    );
  }

  const badLink = token === '' || (reset.error?.status === 422 && reset.error.fields.includes('token'));
  const error = mismatch
    ? t('password.mismatch')
    : reset.error
      ? reset.error.status === 429
        ? t('password.tooMany')
        : reset.error.fields.includes('password')
          ? t('password.tooShort', { count: MIN_PASSWORD_LENGTH })
          : t('password.error')
      : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {badLink ? (
            <>
              <Text style={text.title}>{t('password.reset.badLinkTitle')}</Text>
              <Text style={text.lead}>{t('password.reset.badLink')}</Text>
              <View style={styles.spacer} />
              <Button
                label={t('password.reset.newLink')}
                icon={RotateCw}
                onPress={() => router.replace(status === 'signed-in' ? '/' : '/forgot-password')}
              />
            </>
          ) : (
            <>
              <Text style={text.title}>{t('password.reset.title')}</Text>
              <Text style={text.lead}>{t('password.reset.subtitle')}</Text>
              <View style={{ gap: 6 }}>
                <TextField
                  label={t('password.new')}
                  icon={Lock}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  invalid={reset.error?.fields.includes('password')}
                />
                <Text style={styles.hint}>{t('password.hint', { count: MIN_PASSWORD_LENGTH })}</Text>
              </View>
              <TextField
                label={t('password.repeat')}
                icon={Lock}
                value={repeat}
                onChangeText={setRepeat}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                invalid={mismatch}
                returnKeyType="done"
                onSubmitEditing={save}
              />
              {error ? (
                <Notice icon={CircleAlert} title={error} />
              ) : null}
              <View style={styles.spacer} />
              <Button label={t('password.reset.submit')} icon={Save} busy={reset.isPending} disabled={!password || !repeat} onPress={save} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, gap: 20, paddingTop: 24, paddingHorizontal: 24, paddingBottom: 40 },
  hint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  spacer: { flex: 1 },
});
