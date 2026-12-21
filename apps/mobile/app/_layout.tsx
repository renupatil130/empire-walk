import '../src/tracker'; // registers background location tasks at startup
import { Cinzel_600SemiBold, Cinzel_700Bold } from '@expo-google-fonts/cinzel';
import { CinzelDecorative_700Bold } from '@expo-google-fonts/cinzel-decorative';
import { Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold } from '@expo-google-fonts/rajdhani';
import Mapbox from '@rnmapbox/maps';
import Constants from 'expo-constants';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/state/auth';
import { ThemeProvider } from '../src/state/theme';
import { restoreSession } from '../src/tracker';
import { colors, fonts } from '../src/theme';
import { Loading } from '../src/ui';

Mapbox.setAccessToken((Constants.expoConfig?.extra as any)?.mapboxToken ?? '');

function Gate() {
  const { ready, me } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!ready) return;
    const inAuth = segments[0] === '(auth)';
    const onConsent = inAuth && (segments as string[])[1] === 'consent';
    if (!me) {
      if (!inAuth) router.replace('/(auth)/welcome');
    } else if (!me.locationConsentAt) {
      if (!onConsent) router.replace('/(auth)/consent');
    } else if (inAuth) {
      router.replace('/(tabs)');
    }
  }, [ready, me, segments, router]);

  useEffect(() => {
    if (me) restoreSession().catch(() => {});
  }, [me]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }}><Loading /></View>;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 16, color: colors.goldLight },
        headerTintColor: colors.gold,
        contentStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Activity', presentation: 'modal' }} />
      <Stack.Screen name="group/[id]/index" options={{ title: 'Alliance Hall' }} />
      <Stack.Screen name="group/create" options={{ title: 'Found an Alliance', presentation: 'modal' }} />
      <Stack.Screen name="user/[id]" options={{ title: 'Empire' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="challenges" options={{ title: 'Royal Decrees' }} />
      <Stack.Screen name="battles" options={{ title: 'Wars & Battles' }} />
      <Stack.Screen name="achievements" options={{ title: 'Achievements' }} />
      <Stack.Screen name="shop" options={{ title: 'Empire Shop' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings & Privacy' }} />
      <Stack.Screen name="post/[id]" options={{ title: 'Comments' }} />
      <Stack.Screen name="treasury" options={{ title: 'Royal Treasury' }} />
      <Stack.Screen name="kyc" options={{ title: 'Verify Identity', presentation: 'modal' }} />
      <Stack.Screen name="crest" options={{ title: 'Forge Your Crest', presentation: 'modal' }} />
      <Stack.Screen name="group/[id]/chat" options={{ title: 'War Council' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ CinzelDecorative_700Bold, Cinzel_600SemiBold, Cinzel_700Bold, Rajdhani_500Medium, Rajdhani_600SemiBold, Rajdhani_700Bold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {(scheme) => (
          <React.Fragment key={scheme}>
            <StatusBar style={scheme === 'light' ? 'dark' : 'light'} />
            <AuthProvider>
              <Gate />
            </AuthProvider>
          </React.Fragment>
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
