import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useMe } from '@/api/me';
import { usePacks } from '@/api/packs';

import { TabBar } from '@/components/TabBar';
import { colors } from '@/theme';

/** The signed-in app: Hoy, Menú, Compra and Recetas, under "Tab bar v3". */
export default function TabsLayout() {
  const { t, i18n } = useTranslation();
  const { data: me } = useMe();
  // Right after the first sign-in (an empty library, no packs yet): the packs to start with, once.
  const offering = me?.offerPacks === true;
  const packs = usePacks(offering);
  // Signed in, the account's language wins over the phone's (it's what the recipes come in).
  useEffect(() => {
    if (me && i18n.language !== me.locale) void i18n.changeLanguage(me.locale);
  }, [me, i18n]);

  if (offering && packs.isPending) return null;
  if (offering && (packs.data?.length ?? 0) > 0) return <Redirect href="/empezar" />;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      backBehavior="history"
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="(hoy)" options={{ title: t('tabs.today'), popToTopOnBlur: true }} />
      <Tabs.Screen name="menu" options={{ title: t('tabs.menu'), popToTopOnBlur: true }} />
      <Tabs.Screen name="compra" options={{ title: t('tabs.shopping') }} />
      {/* Leaving a tab drops the recipe open in it, so it opens on its first screen again. */}
      <Tabs.Screen name="recetas" options={{ title: t('tabs.recipes'), popToTopOnBlur: true }} />
    </Tabs>
  );
}
