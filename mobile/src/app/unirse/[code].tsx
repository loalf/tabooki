import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, BookOpen, CalendarDays, CircleAlert, HeartHandshake, House, Info, Lock, Mail, ShoppingBasket, User, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SignUpError, signUpWithInvite } from '@/api/auth';
import { ApiError } from '@/api/client';
import { type InvitePreview, useAcceptInvite, useInvitePreview } from '@/api/household';
import { MIN_PASSWORD_LENGTH } from '@/api/password';
import { useSession } from '@/auth/session';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { Sello } from '@/components/Sello';
import { TextField } from '@/components/TextField';
import { formatNames } from '@/lib/format';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * tabooki.xyz/unirse/K7P-2QX, the link in an invite. Signed in: "v3 · Unirse a una casa".
 * Signed out: "· sin cuenta", a new account straight into the household (or sign in, which
 * comes back here). A link that no longer works: "· ya no sirve".
 */
export default function Join() {
  const { t } = useTranslation();
  const { code = '' } = useLocalSearchParams<{ code?: string }>();
  const { status } = useSession();
  const signedIn = status === 'signed-in';
  const preview = useInvitePreview(code, signedIn);
  const household = preview.data?.householdName ?? '';
  const already = signedIn && preview.data?.alreadyMember === true;
  // Once joining starts the invite gets used up: don't show it as gone on the way to Hoy.
  const [joining, setJoining] = useState(false);

  // Just joined (or signed up, or opened a link to their own household): on to Hoy.
  useEffect(() => {
    if (!already) return;
    toast({ title: t('join.joined', { household }), tone: 'success' });
    router.replace('/');
  }, [already, household, t]);

  if (!joining && preview.error instanceof ApiError && preview.error.status === 404) return <Gone />;
  if (joining || !preview.data || already) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        {preview.error && !joining ? (
          <View style={{ gap: 16, padding: 24, alignSelf: 'stretch' }}>
            <Notice icon={CircleAlert} title={t('join.error.network.title')}>
              {t('join.error.network.detail')}
            </Notice>
            <Button label={t('common.retry')} tone="secondary" onPress={() => void preview.refetch()} />
          </View>
        ) : (
          <ActivityIndicator color={colors.muted} />
        )}
      </SafeAreaView>
    );
  }
  const flow = { code, invite: preview.data, onJoining: setJoining };
  return signedIn ? <JoinHousehold {...flow} /> : <SignUp {...flow} />;
}

/** The inviter's initial next to the Sello, the invitation, and who's in already. */
function Hero({ invite, lead }: { invite: InvitePreview; lead?: string }) {
  const { t, i18n } = useTranslation();
  const members = invite.members ?? [];
  return (
    <View style={styles.hero}>
      <View style={styles.faces}>
        <Sello size={64} />
        <View style={styles.inviter}>
          <Avatar name={invite.invitedBy} size={52} />
        </View>
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {t('join.title', { name: invite.invitedBy, household: invite.householdName })}
      </Text>
      <Text style={styles.lead}>
        {[t('join.inside', { count: members.length, names: formatNames(members, i18n.language) }), lead].filter(Boolean).join(' ')}
      </Text>
    </View>
  );
}

type Flow = { code: string; invite: InvitePreview; onJoining: (joining: boolean) => void };

/** Off to Hoy in the new household. */
function welcome(title: string) {
  toast({ title, tone: 'success' });
  router.replace('/');
}

function JoinHousehold({ code, invite, onJoining }: Flow) {
  const { t } = useTranslation();
  const accept = useAcceptInvite();
  const recipes = invite.recipeCount ?? 0;
  const moving = invite.recipesThatMove ?? 0;
  const rows = [
    { icon: BookOpen, label: recipes > 0 ? t('join.recipes', { count: recipes }) : t('join.recipesNone') },
    { icon: CalendarDays, label: t('join.menu') },
    { icon: ShoppingBasket, label: t('join.shopping') },
    { icon: HeartHandshake, label: t('join.taste') },
  ];
  // Awaited, not mutate callbacks: this screen unmounts while everything reloads.
  const join = async () => {
    onJoining(true);
    try {
      await accept.mutateAsync(code);
      welcome(t('join.joined', { household: invite.householdName }));
    } catch {
      onJoining(false);
      toast({ title: t('join.error.join'), tone: 'error' });
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Hero invite={invite} />
        <View style={styles.card}>
          <Text style={styles.eyebrow}>{t('join.sharing')}</Text>
          {rows.map(({ icon: Icon, label }) => (
            <View key={label} style={styles.shareRow}>
              <Icon size={17} color={colors.action} strokeWidth={2.1} />
              <Text style={styles.shareText}>{label}</Text>
            </View>
          ))}
        </View>
        {moving > 0 ? (
          <View style={styles.note}>
            <Info size={16} color={colors.action} strokeWidth={2.1} />
            <Text style={styles.noteText}>{t('join.yours', { count: moving })}</Text>
          </View>
        ) : null}
        <View style={styles.spacer} />
        <Button label={t('join.join')} icon={House} busy={accept.isPending} onPress={join} />
        <Pressable onPress={() => router.replace('/')} accessibilityRole="button" style={styles.quiet} hitSlop={8}>
          <Text style={styles.quietText}>{t('join.notNow')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function SignUp({ code, invite, onJoining }: Flow) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignUpError | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    onJoining(true);
    try {
      await signUpWithInvite(code, { displayName: name.trim(), email: email.trim(), password, locale: i18n.language.startsWith('en') ? 'en' : 'es' });
      welcome(t('join.joined', { household: invite.householdName }));
    } catch (e) {
      onJoining(false);
      setError(e instanceof SignUpError ? e : new SignUpError('network'));
      setBusy(false);
    }
  }

  const fields = error?.fields ?? [];
  const reason = error?.reason === 'gone' ? null : error?.reason;
  if (error?.reason === 'gone') return <Gone />;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { gap: 14 }]} keyboardShouldPersistTaps="handled">
          <Hero invite={invite} lead={t('join.sharingLine')} />
          <TextField label={t('join.name')} icon={User} value={name} onChangeText={setName} placeholder="Leo" autoComplete="name" textContentType="name" autoCapitalize="words" invalid={fields.includes('displayName')} />
          <TextField
            label={t('signIn.email')}
            icon={Mail}
            value={email}
            onChangeText={setEmail}
            placeholder="leo@ejemplo.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            invalid={fields.includes('email')}
          />
          <View style={{ gap: 6 }}>
            <TextField
              label={t('signIn.password')}
              icon={Lock}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={submit}
              invalid={fields.includes('password')}
            />
            <Text style={styles.hint}>{t('password.hint', { count: MIN_PASSWORD_LENGTH })}</Text>
          </View>
          {reason ? (
            <Notice icon={CircleAlert} title={t(`join.error.${reason}.title`)}>
              {t(`join.error.${reason}.detail`)}
            </Notice>
          ) : null}
          <View style={styles.spacer} />
          <Button label={t('join.createAccount')} icon={UserPlus} busy={busy} disabled={!name.trim() || !email.trim() || !password} onPress={submit} />
          <Pressable onPress={() => router.push('/sign-in')} accessibilityRole="link" style={styles.quiet} hitSlop={8}>
            <Text style={styles.quietText}>{t('join.haveAccount')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Gone() {
  const { t } = useTranslation();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.content}>
        <View style={styles.hero}>
          <Sello size={64} />
          <Text style={styles.title} accessibilityRole="header">
            {t('join.gone.title')}
          </Text>
          <Text style={styles.lead}>{t('join.gone.detail')}</Text>
        </View>
        <View style={styles.spacer} />
        <Button label={t('join.gone.go')} icon={ArrowRight} onPress={() => router.replace('/')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, gap: 18, paddingTop: 28, paddingHorizontal: 24, paddingBottom: 32 },
  hero: { alignItems: 'center', gap: 14 },
  faces: { width: 110, height: 66 },
  inviter: { position: 'absolute', left: 56, top: 6 },
  title: { fontFamily: fonts.display, fontSize: 24, lineHeight: 32, color: colors.ink, textAlign: 'center' },
  lead: { ...text.lead, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  card: { gap: 10, padding: 16, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 11, lineHeight: 16, letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  shareText: { fontFamily: fonts.uiMedium, fontSize: 14, lineHeight: 20, color: colors.ink },
  note: { flexDirection: 'row', gap: 10, padding: 14, backgroundColor: colors.tint, borderRadius: 16 },
  noteText: { flex: 1, fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.ink },
  hint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  spacer: { flex: 1, minHeight: 8 },
  quiet: { alignSelf: 'center', paddingVertical: 6 },
  quietText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.muted },
});
