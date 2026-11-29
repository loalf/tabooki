import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { useRecipe } from '@/api/library';
import { RecipeEditor } from '@/components/edit/RecipeEditor';
import { colors, text } from '@/theme';

/** "v3 · Receta · editar", over the tabs: from "Corregir" on a recipe to check, or "Editar" in its "…". */
export default function EditRecipe() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const recipe = useRecipe(id);
  const insets = useSafeAreaInsets();
  // Loaded once: a refetch while editing mustn't reset what's being typed.
  if (recipe.data) return <RecipeEditor key={recipe.data.id} recipe={recipe.data} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 16, paddingHorizontal: 20, gap: 16 }}>
      <Pressable onPress={() => router.back()} accessibilityRole="button">
        <Text style={[text.body, { color: colors.muted }]}>{t('common.cancel')}</Text>
      </Pressable>
      {recipe.isError ? (
        <Text style={text.lead}>{recipe.error instanceof ApiError && recipe.error.status === 404 ? t('recipe.notFound') : t('library.loadError')}</Text>
      ) : (
        <View style={{ height: 46, borderRadius: 14, backgroundColor: colors.sunk }} />
      )}
    </View>
  );
}
