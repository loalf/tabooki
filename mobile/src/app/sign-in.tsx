import { Link } from 'expo-router';
import { CircleAlert, Lock, LogIn, Mail } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, type TextInputInstance, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignInError, signInWithPassword } from '@/api/auth';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { Sello } from '@/components/Sello';
import { TextField } from '@/components/TextField';
import { colors, fonts, text } from '@/theme';

/**
 * "v3 · Iniciar sesión". "Continuar con Google" and its "o con tu email" divider stay hidden until
 * native Google sign-in is set up in the app (it needs the Google client ids, see docs/PLAN.md).
 */
export default function SignIn() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignInError['reason'] | null>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  async function submit() {
    // The button always looks ready (as designed): with a field empty, it takes you there.
    if (email.trim() === '') return emailRef.current?.focus();
    if (password === '') return passwordRef.current?.focus();
    setBusy(true);
    setError(null);
    try {
      // On success the session flips to signed-in and the router shows the app.
      await signInWithPassword(email.trim(), password);
    } catch (e) {
      setError(e instanceof SignInError ? e.reason : 'network');
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <Sello size={64} />
            <View style={styles.wordmark}>
              <Text style={styles.word}>tabooki</Text>
              <Text style={styles.kana}>タ ブ ー キ</Text>
            </View>
            <Text style={[text.lead, styles.sub]}>{t('signIn.tagline')}</Text>
          </View>

          <TextField
            ref={emailRef}
            label={t('signIn.email')}
            icon={Mail}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setError(null);
            }}
            placeholder="ana@ejemplo.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            invalid={error === 'credentials'}
          />
          <TextField
            ref={passwordRef}
            label={t('signIn.password')}
            icon={Lock}
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setError(null);
            }}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            invalid={error === 'credentials'}
          />
          <View style={styles.forgot}>
            <Link href={{ pathname: '/forgot-password', params: email.trim() ? { email: email.trim() } : {} }} style={text.label}>
              {t('signIn.forgot')}
            </Link>
          </View>

          {error ? (
            <Notice icon={CircleAlert} title={t(`signIn.error.${error}.title`)}>
              {t(`signIn.error.${error}.detail`)}
            </Notice>
          ) : null}

          <Button
            label={t('signIn.submit')}
            icon={LogIn}
            busy={busy}
            onPress={submit}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { gap: 20, paddingTop: 36, paddingHorizontal: 24, paddingBottom: 40 },
  brand: { alignItems: 'center', gap: 14 },
  wordmark: { alignItems: 'center' },
  word: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: colors.paprika },
  kana: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 5, color: colors.muted },
  sub: { width: 280, textAlign: 'center' },
  forgot: { alignItems: 'flex-end' },
});
