import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';

import { colors, radius, tappable, text } from '@/theme';

type Props = {
  label: string;
  onPress: () => void;
  /** primary: paprika ("Entrar", "Cocinar"); secondary: cream ("Cambiar", "Enviar otro enlace"). */
  tone?: 'primary' | 'secondary';
  icon?: LucideIcon;
  /** Shown as a spinner in place of the icon; the button can't be pressed meanwhile. */
  busy?: boolean;
  disabled?: boolean;
  /** Overrides the 52 pt height, e.g. 54 for "Continuar con Google". */
  height?: number;
  style?: ViewStyle;
  children?: React.ReactNode;
};

/** "Botón v3" in the .pen: outline, 16 corners, and a hard shadow it sinks onto when pressed. */
export function Button({ label, onPress, tone = 'primary', icon: Icon, busy, disabled, height = 52, style, children }: Props) {
  const fg = tone === 'primary' ? colors.onAction : colors.ink;
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { height, backgroundColor: tone === 'primary' ? colors.action : colors.surface },
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}>
      {busy ? <ActivityIndicator color={fg} /> : Icon ? <Icon size={20} color={fg} strokeWidth={2.25} /> : null}
      {children}
      <Text style={[text.button, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    ...tappable(),
    borderRadius: radius.button,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  pressed: { transform: [{ translateY: 3 }], boxShadow: `0 0 0 ${colors.ink}` },
  disabled: { opacity: 0.5 },
});
