import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api } from '../../src/api/client';
import { onRealtime } from '../../src/realtime';
import { colors, fonts, glow, goldGradient } from '../../src/theme';
import { useTracker } from '../../src/tracker';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap, string]> = {
  index: ['home-outline', 'home', 'Throne'],
  activity: ['footsteps-outline', 'footsteps', 'Campaigns'],
  map: ['map', 'map', 'War Map'],
  groups: ['shield-outline', 'shield', 'Alliance'],
  leaderboard: ['trophy-outline', 'trophy', 'Fame'],
};

/** Stone-and-gilt tab bar with the War Map as a raised golden medallion. */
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
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <Svg width="100%" height={10} viewBox="0 0 100 10" preserveAspectRatio="none" style={{ marginBottom: -1 }}>
        <Path d="M0 10 L0 9 L38 9 L42 2 L58 2 L62 9 L100 9 L100 10 Z" fill="#0B0810" />
        <Path d="M0 9 L38 9 L42 2 L58 2 L62 9 L100 9" stroke={colors.goldDeep} strokeWidth={0.4} fill="none" />
      </Svg>
      <LinearGradient colors={['#0B0810', '#07060A']} style={{ flexDirection: 'row', paddingBottom: Math.max(insets.bottom, 8), paddingTop: 6 }}>
        {state.routes.filter((r) => ICONS[r.name]).map((route) => {
          const i = state.routes.indexOf(route);
          const focused = state.index === i;
          const [icon, iconOn, label] = ICONS[route.name];
          const go = () => {
            const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !e.defaultPrevented) navigation.navigate(route.name);
          };
          if (route.name === 'map') {
            const marching = tracker.status === 'tracking';
            return (
              <Pressable key={route.key} onPress={go} style={{ flex: 1.2, alignItems: 'center' }}>
                <LinearGradient colors={marching ? [colors.crimson, colors.crimsonDeep] : [...goldGradient]}
                  style={[{ width: 62, height: 62, marginTop: -30, borderRadius: 31, alignItems: 'center', justifyContent: 'center',
                    borderWidth: 3, borderColor: '#0B0810' }, glow(marching ? colors.crimson : colors.gold, focused ? 0.9 : 0.55)]}>
                  <View style={{ position: 'absolute', left: 3, right: 3, top: 3, bottom: 3, borderRadius: 30, borderWidth: 1, borderColor: '#FFFFFF66' }} />
                  <Ionicons name={marching ? 'flag' : 'map'} size={26} color={marching ? colors.goldLight : '#2A1A05'} />
                </LinearGradient>
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 9.5, letterSpacing: 0.8, marginTop: 3, color: focused ? colors.goldLight : colors.textDim }}>
                  {marching ? 'MARCHING' : label.toUpperCase()}
                </Text>
              </Pressable>
            );
          }
          return (
            <Pressable key={route.key} onPress={go} style={{ flex: 1, alignItems: 'center', paddingTop: 4, gap: 3 }}>
              <Ionicons name={focused ? iconOn : icon} size={21} color={focused ? colors.goldLight : colors.textMute} />
              {route.name === 'groups' && chatUnread > 0 && (
                <View style={{ position: 'absolute', top: 0, right: '26%', minWidth: 15, height: 15, borderRadius: 8, backgroundColor: colors.crimson,
                  alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.gold }}>
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 9, color: colors.text }}>{chatUnread > 9 ? '9+' : chatUnread}</Text>
                </View>
              )}
              <Text numberOfLines={1} style={{ fontFamily: focused ? fonts.displayBold : fonts.heading, fontSize: 9, letterSpacing: 0.6, color: focused ? colors.goldLight : colors.textMute }}>
                {label.toUpperCase()}
              </Text>
              {focused && <View style={{ position: 'absolute', top: -6, width: 24, height: 2, backgroundColor: colors.gold }} />}
            </Pressable>
          );
        })}
      </LinearGradient>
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
