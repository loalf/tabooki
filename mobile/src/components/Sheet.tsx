import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme';

/**
 * A bottom sheet as the .pen draws them ("v3 · Cuenta (sheet)"): an ink scrim over the screen, a
 * cream sheet with an ink top rule, 28 corners and a grabber. Closes on the scrim or the back button.
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {open ? (
        <View style={styles.root}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
            <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={label} />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(240)}
            exiting={SlideOutDown.duration(180)}
            style={[styles.sheet, { maxHeight: '88%', paddingBottom: Math.max(insets.bottom, 16) + 18 }]}
            accessibilityViewIsModal>
            <View style={styles.grabberRow}>
              <View style={styles.grabber} />
            </View>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </Animated.View>
        </View>
      ) : null}
    </Modal>
  );
}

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
  },
  grabberRow: { alignItems: 'center', paddingBottom: 16 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line },
  content: { gap: 16, paddingHorizontal: 20 },
});
