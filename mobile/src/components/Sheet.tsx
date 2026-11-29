import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, column } from '@/theme';

/**
 * A bottom sheet as the .pen draws them ("v3 · Cuenta (sheet)"): an ink scrim over the screen, a
 * cream sheet with an ink top rule, 28 corners and a grabber. Closes on the scrim or the back button.
 * The modal draws edge to edge, so nothing resizes it for the keyboard: it rises above it itself.
 */
export function Sheet({
  open,
  onClose,
  label,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
  /** Stays at the bottom while the content scrolls ("Ver 7 de 24 recetas"). */
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open ? (
        <KeyboardAvoidingView behavior="padding" style={styles.root}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
            <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={label} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(240)}
            exiting={SlideOutDown.duration(180)}
            style={[styles.sheet, column, { maxHeight: '92%', paddingBottom: footer ? 0 : Math.max(insets.bottom, 16) + 18 + OVERLAP }]}
            accessibilityViewIsModal>
            <View style={styles.grabberRow}>
              <View style={styles.grabber} />
            </View>
            <ScrollView contentContainerStyle={[styles.content, footer ? { paddingBottom: 18 } : null]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
            {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 + OVERLAP }]}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

/** The keyboard's height comes rounded: the sheet runs a little under it so no hairline of the screen shows between them. */
const OVERLAP = 2;

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { flex: 1, backgroundColor: 'rgba(58, 34, 19, 0.6)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.ink,
    paddingTop: 10,
    marginBottom: -OVERLAP,
  },
  grabberRow: { alignItems: 'center', paddingBottom: 16 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line },
  content: { gap: 16, paddingHorizontal: 20 },
  footer: { paddingTop: 12, paddingHorizontal: 20, borderTopWidth: 1.5, borderTopColor: colors.line, backgroundColor: colors.bg },
});
