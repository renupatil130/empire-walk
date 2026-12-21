import '../src/tracker'; // registers background location tasks at startup
import { InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif';
import { InterTight_300Light, InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold } from '@expo-google-fonts/inter-tight';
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
        headerTitleStyle: { fontFamily: fonts.bodyBold, fontSize: 16, color: colors.text },
        headerTintColor: colors.text,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Activity', presentation: 'modal' }} />
      <Stack.Screen name="group/[id]/index" options={{ title: 'Alliance' }} />
      <Stack.Screen name="group/create" options={{ title: 'New alliance', presentation: 'modal' }} />
      <Stack.Screen name="user/[id]" options={{ title: 'Empire' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="challenges" options={{ title: 'Decrees' }} />
      <Stack.Screen name="battles" options={{ title: 'Wars' }} />
      <Stack.Screen name="achievements" options={{ title: 'Achievements' }} />
      <Stack.Screen name="shop" options={{ title: 'Shop' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="post/[id]" options={{ title: 'Comments' }} />
      <Stack.Screen name="treasury" options={{ title: 'Treasury' }} />
      <Stack.Screen name="kyc" options={{ title: 'Verify identity', presentation: 'modal' }} />
      <Stack.Screen name="crest" options={{ title: 'Your crest', presentation: 'modal' }} />
      <Stack.Screen name="group/[id]/chat" options={{ title: 'Council' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ InstrumentSerif_400Regular, InstrumentSerif_400Regular_Italic, InterTight_300Light, InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold });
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
