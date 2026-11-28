import { Tabs } from 'expo-router/tabs';
import { useTranslation } from 'react-i18next';

import { TabBar } from '@/components/TabBar';
import { colors } from '@/theme';

/** The signed-in app: Hoy, Menú, Compra and Recetas, under "Tab bar v3". */
export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.today') }} />
      <Tabs.Screen name="menu" options={{ title: t('tabs.menu') }} />
      <Tabs.Screen name="compra" options={{ title: t('tabs.shopping') }} />
      <Tabs.Screen name="recetas" options={{ title: t('tabs.recipes') }} />
    </Tabs>
  );
}
