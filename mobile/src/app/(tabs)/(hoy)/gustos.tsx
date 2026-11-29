import { router } from 'expo-router';
import { ArrowLeft, ListRestart, Sparkles, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type TasteAnswers, type TasteProfile, type TasteRules, useForgetTaste, useSaveTaste, useTasteProfile } from '@/api/taste';
import { backToAccount } from '@/components/AccountSheet';
import { Button } from '@/components/Button';
import { NotesCard, NotesSheet, RuleCard, RuleSheet, Suggestions, Summary } from '@/components/taste/Rules';
import { impactWarnings, ruleLines } from '@/lib/taste';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * "v3 · Gustos de la casa", from the account sheet: what we understood, a suggestion from the
 * swaps, every rule (the pencil changes or removes it, saved at once) and the notes. "Cambiar
 * respuestas" goes through the questions again. Before any answers: what it's for, and start.
 */
export default function Tastes() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const profile = useTasteProfile();

  return (
    <ScrollView style={[styles.screen, { marginTop: insets.top }]} contentContainerStyle={[styles.content, { paddingTop: 12 }]}>
      <Pressable onPress={backToAccount} style={styles.back} hitSlop={8} accessibilityRole="button">
        <ArrowLeft size={20} color={colors.ink} strokeWidth={2.25} />
        <Text style={styles.backText}>{t('account.title')}</Text>
      </Pressable>
      <Text style={styles.title} accessibilityRole="header">
        {t('taste.title')}
      </Text>
      {profile.isPending ? (
        <ActivityIndicator color={colors.muted} style={{ marginTop: 40 }} />
      ) : profile.isError ? (
        <Text style={text.lead}>{t('taste.loadError')}</Text>
      ) : profile.data ? (
        <Saved profile={profile.data} />
      ) : (
        <Intro />
      )}
    </ScrollView>
  );
}

function Intro() {
  const { t } = useTranslation();
  return (
    <>
      <Suggestions />
      <View style={styles.intro}>
        <Sparkles size={26} color={colors.action} strokeWidth={2} />
        <Text style={styles.introTitle}>{t('taste.intro.title')}</Text>
        <Text style={text.lead}>{t('taste.intro.text')}</Text>
        <Button label={t('taste.v3.start')} onPress={() => router.push('/gustos-preguntas')} />
      </View>
    </>
  );
}

function Saved({ profile }: { profile: TasteProfile }) {
  const { t, i18n } = useTranslation();
  const save = useSaveTaste();
  const forget = useForgetTaste();
  // The rule open in its sheet, by id: once saved, it reads as it is now.
  const [editing, setEditing] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const language = i18n.language.startsWith('en') ? 'en' : 'es';
  const rules = profile.rules as TasteRules;
  const warnings = impactWarnings(profile.impact, t);
  const editingLine = editing ? (ruleLines(rules, profile.impact, t, i18n.language).find((line) => line.id === editing) ?? null) : null;
  // A rule changed here is saved at once; the summary is written again in the background.
  const saveLikings = (next: TasteRules, notes: string | null) =>
    save.mutate({ answers: (profile.answers ?? {}) as TasteAnswers, rules: next, notes, summary: null }, { onError: () => toast({ title: t('taste.saveError'), tone: 'error' }) });
  const updated =
    profile.updatedBy && profile.updatedAt
      ? t('taste.updatedBy', { name: profile.updatedBy, date: new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(new Date(profile.updatedAt)) }).replace(/\.$/, '')
      : null;

  const confirmForget = () =>
    Alert.alert(t('taste.v3.forgetTitle'), t('taste.forget.confirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('taste.forget.yes'), style: 'destructive', onPress: () => forget.mutate() },
    ]);

  return (
    <>
      {profile.summary ? (
        <Summary summary={profile.summary[language]} footer={updated} />
      ) : profile.summaryPending ? (
        <View style={[styles.pending]}>
          <ActivityIndicator color={colors.muted} size="small" />
          <Text style={text.lead}>{t('taste.summaryPending')}</Text>
        </View>
      ) : null}

      <Suggestions />

      <View style={{ gap: 10, opacity: save.isPending ? 0.6 : 1 }}>
        <Text style={styles.eyebrow}>{t('taste.v3.rules')}</Text>
        <RuleCard rules={rules} impact={profile.impact} onEdit={(line) => setEditing(line.id)} />
      </View>

      {warnings.map((warning) => (
        <View key={warning} style={styles.warning}>
          <TriangleAlert size={17} color={colors.ink} strokeWidth={2.25} style={{ marginTop: 2 }} />
          <Text style={[text.body, { flex: 1 }]}>{warning}</Text>
        </View>
      ))}

      {profile.notes ? <NotesCard notes={profile.notes} impact={profile.impact} onPress={() => setNotesOpen(true)} /> : null}

      <Button label={t('taste.edit')} icon={ListRestart} tone="secondary" onPress={() => router.push('/gustos-preguntas')} height={56} />
      <Pressable onPress={confirmForget} disabled={forget.isPending} style={styles.forget} accessibilityRole="button">
        <Text style={styles.forgetText}>{t('taste.forget.button')}</Text>
      </Pressable>

      <RuleSheet line={editingLine} rules={rules} onChange={(next) => saveLikings(next, profile.notes ?? null)} onClose={() => setEditing(null)} />
      {notesOpen ? <NotesSheet notes={profile.notes ?? ''} onSave={(notes) => saveLikings(rules, notes)} onClose={() => setNotesOpen(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 18 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', height: 36 },
  backText: { fontFamily: fonts.uiBold, fontSize: 15, lineHeight: 21, color: colors.ink },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 42, color: colors.ink, marginTop: -4 },
  eyebrow: { fontFamily: fonts.uiBold, fontSize: 12, lineHeight: 17, letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase' },
  intro: { gap: 12, padding: 20, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.surface },
  introTitle: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.tint },
  warning: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: colors.yolk, backgroundColor: '#FDEBC4' },
  forget: { alignSelf: 'center', paddingVertical: 6, marginTop: -6 },
  forgetText: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.muted },
});
