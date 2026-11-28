import type { LucideIcon } from 'lucide-react-native';
import { forwardRef } from 'react';
import { StyleSheet, Text, TextInput, type TextInputInstance, type TextInputProps, View } from 'react-native';

import { colors, fonts, radius, text } from '@/theme';

type Props = TextInputProps & { label: string; icon: LucideIcon; invalid?: boolean };

/** A labelled input as in "v3 · Iniciar sesión": cream field, 1.5 ink outline, muted icon. */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField({ label, icon: Icon, invalid, style, ...input }, ref) {
  return (
    <View style={styles.field}>
      <Text style={text.label}>{label}</Text>
      <View style={[styles.input, invalid && styles.invalid]}>
        <Icon size={17} color={colors.muted} strokeWidth={2.25} />
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          selectionColor={colors.action}
          style={[styles.value, style]}
          {...input}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderRadius: radius.field,
  },
  invalid: { borderColor: colors.action, borderWidth: 2 },
  value: { flex: 1, height: '100%', fontFamily: fonts.uiMedium, fontSize: 15, color: colors.ink, padding: 0 },
});
