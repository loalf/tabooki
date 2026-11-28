/**
 * Tabooki v3 "olla" tokens, copied from the `o-*` variables in docs/design/tabooki.pen.
 * Keep the names in step with the .pen so a design maps to code one-to-one.
 */
import type { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  bg: '#FFF6E6',
  surface: '#FFFDF8',
  sunk: '#F8EBD3',
  ink: '#3A2213',
  muted: '#7A5E4A',
  line: '#EAD6B4',
  /** The logo's paprika. Use `action` for buttons and text: it has the contrast. */
  paprika: '#D2531A',
  action: '#C04A15',
  onAction: '#FFF9EC',
  tint: '#FBE3D2',
  yolk: '#F3A81C',
} as const;

/**
 * Custom fonts have no weight axis on Android, so each weight is its own family:
 * pick the family, never `fontWeight`.
 */
export const fonts = {
  display: 'MochiyPopOne_400Regular',
  ui: 'ZenMaruGothic_400Regular',
  uiMedium: 'ZenMaruGothic_500Medium',
  uiBold: 'ZenMaruGothic_700Bold',
} as const;

export const radius = { button: 16, card: 20, pill: 999 } as const;

/** Outline plus a hard ink shadow: only on things you can tap. */
export function tappable(depth: 2 | 3 = 3): ViewStyle {
  return {
    borderWidth: 2,
    borderColor: colors.ink,
    boxShadow: `0 ${depth}px 0 ${colors.ink}`,
  };
}

export const text = {
  title: { fontFamily: fonts.display, fontSize: 28, color: colors.ink },
  body: { fontFamily: fonts.ui, fontSize: 16, lineHeight: 22, color: colors.ink },
  muted: { fontFamily: fonts.ui, fontSize: 14, lineHeight: 20, color: colors.muted },
  button: { fontFamily: fonts.uiBold, fontSize: 17 },
} satisfies Record<string, TextStyle>;
