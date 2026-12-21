import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import { onRealtime } from '../../src/realtime';
import { colors, fonts, glow, scheme } from '../../src/theme';
import { useTracker } from '../../src/tracker';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap, string]> = {
  index: ['home-outline', 'home', 'Throne'],
  activity: ['footsteps-outline', 'footsteps', 'Marches'],
  map: ['navigate-outline', 'navigate', 'Map'],
  groups: ['people-outline', 'people', 'Alliance'],
  leaderboard: ['trophy-outline', 'trophy', 'Fame'],
};

/** Floating glass capsule. The active tab becomes an inverted pill with its label. */
// Props come from React Navigation's bottom-tab navigator (used inside expo-router's <Tabs>).
type TabBarProps = { state: { index: number; routes: { key: string; name: string }[] }; navigation: any };

function EmpireTabBar({ state, navigation }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const tracker = useTracker();
  const [chatUnread, setChatUnread] = useState(0);
  useEffect(() => {
    const load = () => { api<{ unread: number }>('/me/chat-unread').then((r) => setChatUnread(r.unread)).catch(() => {}); };
    load();
    return onRealtime('chat:message', load);
  }, [state.index]);

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 12), alignItems: 'center' }}>
      <BlurView intensity={50} tint={scheme === 'light' ? 'light' : 'dark'}
        style={[{ flexDirection: 'row', alignItems: 'center', gap: 2, padding: 6, borderRadius: 999, overflow: 'hidden',
          backgroundColor: colors.glass, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: colors.hairline }, glow()]}>
        {state.routes.filter((r) => ICONS[r.name]).map((route) => {
          const i = state.routes.indexOf(route);
          const focused = state.index === i;
          const [icon, iconOn, label] = ICONS[route.name];
          const marching = route.name === 'map' && tracker.status === 'tracking';
          const go = () => {
            const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable key={route.key} onPress={go} hitSlop={4}
              style={{ height: 48, minWidth: 48, paddingHorizontal: focused ? 16 : 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
                backgroundColor: focused ? colors.text : 'transparent' }}>
              <Ionicons name={marching ? 'radio-button-on' : focused ? iconOn : icon} size={20} color={focused ? colors.bg : marching ? colors.text : colors.textDim} />
              {focused && <Text style={{ fontFamily: fonts.bodyBold, fontSize: 13.5, letterSpacing: -0.2, color: colors.bg }}>{marching ? 'Marching' : label}</Text>}
              {route.name === 'groups' && chatUnread > 0 && !focused && (
                <View style={{ position: 'absolute', top: 10, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.text, borderWidth: 1.5, borderColor: colors.bg }} />
              )}
            </Pressable>
          );
        })}
      </BlurView>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(p: any) => <EmpireTabBar {...p} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="groups" />
      <Tabs.Screen name="leaderboard" />
      <Tabs.Screen name="profile" options={{ href: null }} />
    </Tabs>
  );
}
