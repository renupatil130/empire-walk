import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../api/client';
import { compact } from '../format';
import { onRealtime } from '../realtime';
import { useAuth } from '../state/auth';
import { colors, fonts } from '../theme';
import { Coin, Crest, Medallion } from './heraldry';

/**
 * The resource bar every strategy game has: your crest and rank on the left, treasury on the
 * right, alerts at the far end. Tapping coins opens the Treasury.
 */
export function Hud({ translucent }: { translucent?: boolean }) {
  const { me } = useAuth();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('/notifications?limit=1').then((r) => setUnread(r.unread)).catch(() => {});
    return onRealtime('notification', () => setUnread((u) => u + 1));
  }, []);
  if (!me) return null;
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 10 }}>
      <Pressable onPress={() => router.push('/(tabs)/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        <View>
          <Crest crest={me.crest} fallbackColor={me.color} size={34} />
          <View style={{ position: 'absolute', right: -10, bottom: -6 }}>
            <Medallion level={me.level} progress={me.progress?.overall ?? 1} size={24} />
          </View>
        </View>
        <View style={{ flex: 1, marginLeft: 6 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.displayBold, color: colors.text, fontSize: 13.5 }}>{me.empireName}</Text>
          <Text numberOfLines={1} style={{ fontFamily: fonts.heading, color: colors.gold, fontSize: 9.5, letterSpacing: 1.4, textTransform: 'uppercase' }}>
            {me.levelTitle}{me.region ? ` · ${me.region.district}` : ''}
          </Text>
        </View>
      </Pressable>
      <Pressable onPress={() => router.push('/treasury')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#0008',
        borderWidth: 1, borderColor: colors.goldDark, borderRadius: 3, paddingHorizontal: 8, paddingVertical: 5 }}>
        {(['gold', 'silver', 'bronze'] as const).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Coin kind={k} size={16} />
            <Text style={{ fontFamily: fonts.number, fontSize: 13.5, color: k === 'gold' ? colors.goldLight : k === 'silver' ? colors.silver : colors.bronze }}>
              {compact(me.stats[k])}
            </Text>
          </View>
        ))}
      </Pressable>
      <Pressable onPress={() => { setUnread(0); router.push('/notifications'); }} hitSlop={10}>
        <Ionicons name="notifications" size={22} color={colors.goldLight} />
        {unread > 0 && (
          <View style={{ position: 'absolute', right: -5, top: -4, minWidth: 15, height: 15, borderRadius: 8, backgroundColor: colors.crimson,
            alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.gold }}>
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 9, color: colors.text }}>{unread > 9 ? '9+' : unread}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
  if (!translucent) return <View style={{ borderBottomWidth: 1, borderColor: colors.goldDark, backgroundColor: '#0B0810' }}>{body}</View>;
  return (
    <BlurView intensity={40} tint="dark" style={{ borderBottomWidth: 1, borderColor: colors.goldDark + 'AA', backgroundColor: '#07060A99', overflow: 'hidden' }}>
      {body}
    </BlurView>
  );
}
