import '@/i18n';

import { MochiyPopOne_400Regular } from '@expo-google-fonts/mochiy-pop-one';
import {
  ZenMaruGothic_400Regular,
  ZenMaruGothic_500Medium,
  ZenMaruGothic_700Bold,
} from '@expo-google-fonts/zen-maru-gothic';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as Network from 'expo-network';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { registerShoppingMutations } from '@/api/shopping';
import { SessionProvider, useSession } from '@/auth/session';
import { Toaster } from '@/components/Toaster';
import { colors, column } from '@/theme';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();
// Ticking things off in the shop works offline: the changes wait, paused, until it's back.
registerShoppingMutations(queryClient);
onlineManager.setEventListener((setOnline) => {
  const online = (state: Network.NetworkState) => setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  void Network.getNetworkStateAsync().then(online);
  const subscription = Network.addNetworkStateListener(online);
  return () => subscription.remove();
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    MochiyPopOne_400Regular,
    ZenMaruGothic_400Regular,
    ZenMaruGothic_500Medium,
    ZenMaruGothic_700Bold,
  });

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: Platform.OS === 'web' ? colors.sunk : colors.bg }}>
      <View style={[{ flex: 1 }, column]}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <StatusBar style="dark" />
            <Routes fontsReady={fontsLoaded || fontError !== null} />
            <Toaster />
          </SessionProvider>
        </QueryClientProvider>
      </View>
    </GestureHandlerRootView>
  );
}

/** Signed out: only sign-in and its "forgot password". Signed in: the app's tabs. */
function Routes({ fontsReady }: { fontsReady: boolean }) {
  const { status } = useSession();
  const ready = fontsReady && status !== 'loading';

  // Keep the splash up until the fonts and the session are known: no system-font flash, and no
  // sign-in screen flashing past someone who is already signed in.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={status === 'signed-in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="cook/[id]" />
        <Stack.Screen name="edit/[id]" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        <Stack.Screen name="gustos-preguntas" />
        <Stack.Screen name="empezar" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signed-out'}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      {/* Emailed and shared links open these, signed in or not. */}
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="unirse/[code]" />
    </Stack>
  );
}
