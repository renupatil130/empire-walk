import '../src/tracker'; // registers background location tasks at startup
import { ChakraPetch_400Regular, ChakraPetch_500Medium, ChakraPetch_700Bold } from '@expo-google-fonts/chakra-petch';
import { Orbitron_700Bold, Orbitron_800ExtraBold } from '@expo-google-fonts/orbitron';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../src/state/auth';
import { restoreSession } from '../src/tracker';
import { colors, fonts } from '../src/theme';
import { Loading } from '../src/ui';

SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});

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
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 15 },
        contentStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Activity', presentation: 'modal' }} />
      <Stack.Screen name="group/[id]" options={{ title: 'Empire Group' }} />
      <Stack.Screen name="group/create" options={{ title: 'Found a Group', presentation: 'modal' }} />
      <Stack.Screen name="user/[id]" options={{ title: 'Empire' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="challenges" options={{ title: 'Challenges' }} />
      <Stack.Screen name="battles" options={{ title: 'Battles' }} />
      <Stack.Screen name="achievements" options={{ title: 'Achievements' }} />
      <Stack.Screen name="shop" options={{ title: 'Empire Shop' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings & Privacy' }} />
      <Stack.Screen name="post/[id]" options={{ title: 'Comments' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Orbitron_700Bold, Orbitron_800ExtraBold, ChakraPetch_400Regular, ChakraPetch_500Medium, ChakraPetch_700Bold });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
