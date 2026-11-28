import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** Hoy and the recipes opened from it: the tab bar stays, and back comes back to Hoy. */
export default function TodayLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
