import type { BottomTabBarProps } from 'expo-router/tabs';
import { BookOpen, CalendarDays, CookingPot, type LucideIcon, ShoppingBasket } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/theme';

/** Icons per route name, as in "Tab bar v3". */
const ICONS: Record<string, LucideIcon> = {
  '(hoy)': CookingPot,
  menu: CalendarDays,
  compra: ShoppingBasket,
  recetas: BookOpen,
};

/** "Tab bar v3": cream bar with an ink top rule; the current tab sits in a tinted pill. */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const label = typeof options.title === 'string' ? options.title : route.name;
        const Icon = ICONS[route.name] ?? CookingPot;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={onPress}
            style={styles.tab}>
            <View style={[styles.pill, focused && styles.pillOn]}>
              <Icon size={22} color={focused ? colors.action : colors.muted} strokeWidth={2.1} />
            </View>
            <Text style={[styles.label, focused && styles.labelOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 6,
    paddingHorizontal: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
  },
  tab: { width: 76, alignItems: 'center', gap: 3 },
  pill: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: colors.tint },
  label: { fontFamily: fonts.uiMedium, fontSize: 11, lineHeight: 16, color: colors.muted },
  labelOn: { fontFamily: fonts.uiBold, color: colors.ink },
});
