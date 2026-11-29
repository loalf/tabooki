import { Lock } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useMe } from '@/api/me';
import { MIN_PASSWORD_LENGTH, useChangePassword } from '@/api/password';
import { Button } from '@/components/Button';
import { Sheet } from '@/components/Sheet';
import { TextField } from '@/components/TextField';
import { toast } from '@/lib/toast';
import { colors, fonts, text } from '@/theme';

/**
 * "Contraseña" from the account sheet: change it, or add one after signing up with Google (no
 * current password then). This phone stays signed in; the others are signed out.
 */
export function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { data: me } = useMe();
  const change = useChangePassword();
  const adding = me?.hasPassword === false;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [mismatch, setMismatch] = useState(false);

  const close = () => {
    setCurrent('');
    setNext('');
    setRepeat('');
    setMismatch(false);
    change.reset();
    onClose();
  };
  const save = () => {
    if (next !== repeat) return setMismatch(true);
    setMismatch(false);
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          close();
          toast({ title: t('password.change.done'), tone: 'success' });
        },
      },
    );
  };

  const fields = change.error?.fields ?? [];
  const error = mismatch
    ? t('password.mismatch')
    : change.error
      ? change.error.status === 429
        ? t('password.tooMany')
        : fields.includes('currentPassword')
          ? t('password.change.wrongCurrent')
          : fields.includes('newPassword')
            ? next === current
              ? t('password.change.same')
              : t('password.tooShort', { count: MIN_PASSWORD_LENGTH })
            : t('password.error')
      : null;

  return (
    <Sheet
      open={open}
      onClose={close}
      label={t('common.close')}
      footer={
        <Button
          label={adding ? t('password.add.submit') : t('password.change.submit')}
          busy={change.isPending}
          disabled={!next || !repeat || (!adding && !current)}
          onPress={save}
        />
      }>
      <View style={{ gap: 4 }}>
        <Text style={styles.title}>{t('password.change.title')}</Text>
        <Text style={text.lead}>{adding ? t('password.add.hint') : t('password.change.otherDevices')}</Text>
      </View>
      {!adding ? (
        <TextField
          label={t('password.current')}
          icon={Lock}
          value={current}
          onChangeText={setCurrent}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          invalid={fields.includes('currentPassword')}
        />
      ) : null}
      <View style={{ gap: 6 }}>
        <TextField
          label={t('password.new')}
          icon={Lock}
          value={next}
          onChangeText={setNext}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          invalid={fields.includes('newPassword')}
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
        onSubmitEditing={save}
      />
      {adding ? <Text style={styles.hint}>{t('password.change.otherDevices')}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 30, color: colors.ink },
  hint: { fontFamily: fonts.uiMedium, fontSize: 12, lineHeight: 17, color: colors.muted },
  error: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.action },
});
