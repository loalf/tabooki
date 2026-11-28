import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** The week's menu and the recipes opened from it: back comes back to the menu. */
export default function MenuLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
