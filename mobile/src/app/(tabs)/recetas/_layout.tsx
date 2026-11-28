import { Stack } from 'expo-router';

import { colors } from '@/theme';

/** The library and the recipes opened from it: the tab bar stays, and back comes back to the library. */
export default function RecipesLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
