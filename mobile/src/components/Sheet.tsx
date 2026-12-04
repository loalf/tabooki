import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, column } from '@/theme';

/**
 * A bottom sheet as the .pen draws them ("v3 · Cuenta (sheet)"): an ink scrim over the screen, a
 * cream sheet with an ink top rule, 28 corners and a grabber. Closes on the scrim, the back button or
 * by dragging the grabber down; however tall it grows, a strip of scrim stays below the status bar.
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
  const dy = useSharedValue(0);
  // Dragged off the screen already: sliding it out again would jump it back up first.
  const [dragged, setDragged] = useState(false);
  const dismiss = () => {
    setDragged(true);
    onClose();
  };
  const pan = usePanGesture({
    activeOffsetY: 4,
    onUpdate: (e) => {
      'worklet';
      dy.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (dy.value > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        dy.value = withTiming(1000, { duration: 160 }, () => scheduleOnRN(dismiss));
      } else {
        dy.value = withTiming(0, { duration: 160 });
      }
    },
  });
  const follow = useAnimatedStyle(() => ({ transform: [{ translateY: dy.value }] }));
  const opened = () => {
    dy.set(0);
    setDragged(false);
  };
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose} onShow={opened}>
      {open ? (
        <GestureHandlerRootView style={styles.fill}>
          <KeyboardAvoidingView behavior="padding" style={[styles.root, { paddingTop: insets.top + SCRIM_STRIP }]}>
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
              <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel={label} />
            </Animated.View>
            <Animated.View
              entering={SlideInDown.duration(240)}
              exiting={dragged ? undefined : SlideOutDown.duration(180)}
              style={[styles.sheet, column, { paddingBottom: footer ? 0 : Math.max(insets.bottom, 16) + 18 + OVERLAP }, follow]}
              accessibilityViewIsModal>
              <GestureDetector gesture={pan}>
                <View style={styles.grabberRow}>
                  <View style={styles.grabber} />
                </View>
              </GestureDetector>
              <ScrollView
                contentContainerStyle={[styles.content, footer ? { paddingBottom: 18 } : null]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled">
                {children}
              </ScrollView>
              {footer ? <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 + OVERLAP }]}>{footer}</View> : null}
            </Animated.View>
          </KeyboardAvoidingView>
        </GestureHandlerRootView>
      ) : null}
    </Modal>
  );
}

/** The keyboard's height comes rounded: the sheet runs a little under it so no hairline of the screen shows between them. */
const OVERLAP = 2;
/** Scrim left between the status bar and the tallest sheet, to tap it closed. */
const SCRIM_STRIP = 56;
/** How far, or how fast (pt/s), the grabber must be pulled down to close the sheet. */
const DISMISS_DISTANCE = 90;
const DISMISS_VELOCITY = 700;

const styles = StyleSheet.create({
  fill: { flex: 1 },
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
    marginBottom: -OVERLAP,
    // Views don't shrink by default: without this a tall sheet runs up past the strip and the top of the screen.
    flexShrink: 1,
  },
  // Tall enough to catch a thumb: the sheet's whole top edge drags it.
  grabberRow: { alignItems: 'center', paddingTop: 10, paddingBottom: 16 },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line },
  content: { gap: 16, paddingHorizontal: 20 },
  footer: { paddingTop: 12, paddingHorizontal: 20, borderTopWidth: 1.5, borderTopColor: colors.line, backgroundColor: colors.bg },
});
