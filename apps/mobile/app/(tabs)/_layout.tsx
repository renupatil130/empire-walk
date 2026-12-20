import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { colors, fonts, glow } from '../../src/theme';
import { useTracker } from '../../src/tracker';

type Icon = keyof typeof Ionicons.glyphMap;

export default function TabsLayout() {
  const tracker = useTracker();
  const icon = (name: Icon, focusedName: Icon) =>
    ({ color, focused }: { color: unknown; focused: boolean }) => <Ionicons name={focused ? focusedName : name} size={22} color={color as string} />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.cyan,
        tabBarInactiveTintColor: colors.textMute,
        tabBarLabelStyle: { fontFamily: fonts.bodyBold, fontSize: 10, letterSpacing: 0.5 },
        tabBarStyle: { backgroundColor: '#0A0A16F2', borderTopColor: colors.border, height: 84, paddingTop: 6, position: 'absolute' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: icon('pulse-outline', 'pulse') }} />
      <Tabs.Screen
        name="map"
        options={{
          title: 'Empire',
          tabBarIcon: ({ focused }) => (
            <View style={[{
              width: 58, height: 58, borderRadius: 29, marginTop: -26, alignItems: 'center', justifyContent: 'center',
              backgroundColor: tracker.status === 'tracking' ? colors.magenta : colors.cyan, borderWidth: 4, borderColor: colors.bg,
            }, glow(tracker.status === 'tracking' ? colors.magenta : colors.cyan, focused ? 0.9 : 0.5)]}>
              <Ionicons name={tracker.status === 'tracking' ? 'radio' : 'map'} size={26} color={colors.bg} />
            </View>
          ),
          tabBarLabel: 'Empire Map',
        }}
      />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarIcon: icon('people-outline', 'people') }} />
      <Tabs.Screen name="leaderboard" options={{ title: 'Ranks', tabBarIcon: icon('trophy-outline', 'trophy') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle-outline', 'person-circle') }} />
    </Tabs>
  );
}
