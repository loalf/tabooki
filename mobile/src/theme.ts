/**
 * Tabooki v3 "olla" tokens, copied from the `o-*` variables in docs/design/tabooki.pen.
 * Keep the names in step with the .pen so a design maps to code one-to-one.
 */
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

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

/** In a browser the app keeps a phone's width, in the middle of a wide window; sheets too. */
export const column: ViewStyle = Platform.OS === 'web' ? { width: '100%', maxWidth: 560, alignSelf: 'center' } : {};

export const radius = { field: 16, button: 16, card: 18, pill: 999 } as const;

/** Outline plus a hard ink shadow: only on things you can tap. */
export function tappable(depth: 2 | 3 = 3): ViewStyle {
  return {
    borderWidth: 2,
    borderColor: colors.ink,
    boxShadow: `0 ${depth}px 0 ${colors.ink}`,
  };
}

/** Text styles as the .pen uses them (size, family, line height). */
export const text = {
  /** Screen titles: "Recupera tu contraseña". */
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, color: colors.ink },
  /** Body copy, mostly muted under a title. */
  lead: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.muted },
  body: { fontFamily: fonts.uiMedium, fontSize: 15, lineHeight: 21, color: colors.ink },
  small: { fontFamily: fonts.uiMedium, fontSize: 13, lineHeight: 19, color: colors.ink },
  /** Field labels and small links. */
  label: { fontFamily: fonts.uiBold, fontSize: 13, lineHeight: 19, color: colors.ink },
  button: { fontFamily: fonts.uiBold, fontSize: 17, lineHeight: 24 },
} satisfies Record<string, TextStyle>;
