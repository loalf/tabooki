import { CircleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dismissToast, onToast, type Toast } from '@/lib/toast';
import { colors, fonts } from '@/theme';

const SHOWN_FOR = 5000;
/** Above the tab bar. */
const LIFT = 84;

/** Where toasts appear: an ink pill over the tab bar, with its undo. */
export function Toaster() {
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<Toast | null>(null);

  useEffect(() => onToast(setShown), []);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => dismissToast(shown.id), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [shown]);

  if (!shown) return null;
  const Icon = shown.tone === 'error' ? CircleAlert : shown.icon;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', paddingBottom: insets.bottom + LIFT }]}>
      <Animated.View key={shown.id} entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(150)} style={styles.toast} accessibilityLiveRegion="polite">
        {Icon ? <Icon size={18} color={shown.tone === 'error' ? colors.yolk : colors.onAction} strokeWidth={2.25} /> : null}
        <Text style={styles.title} numberOfLines={2}>
          {shown.title}
        </Text>
        {shown.action ? (
          <Pressable
            onPress={() => {
              shown.action!.run();
              dismissToast(shown.id);
            }}
            hitSlop={8}
            accessibilityRole="button">
            <Text style={styles.action}>{shown.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.ink,
  },
  title: { flex: 1, fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.onAction },
  action: { fontFamily: fonts.uiBold, fontSize: 14, lineHeight: 20, color: colors.yolk },
});
