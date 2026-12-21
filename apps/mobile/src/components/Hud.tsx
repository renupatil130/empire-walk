import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../api/client';
import { compact } from '../format';
import { onRealtime } from '../realtime';
import { useAuth } from '../state/auth';
import { colors, fonts, scheme, typo } from '../theme';
import { Coin, Crest } from './heraldry';

/**
 * The resource bar every strategy game has: your crest and rank on the left, treasury on the
 * right, alerts at the far end. Tapping coins opens the Treasury.
 */
export function Hud({ translucent, bare }: { translucent?: boolean; bare?: boolean }) {
  const { me } = useAuth();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('/notifications?limit=1').then((r) => setUnread(r.unread)).catch(() => {});
    return onRealtime('notification', () => setUnread((u) => u + 1));
  }, []);
  if (!me) return null;
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 10, gap: 10 }}>
      <Pressable onPress={() => router.push('/(tabs)/profile')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
        <Crest crest={me.crest} fallbackColor={me.color} size={24} />
        {!bare && <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.bodyBold, color: colors.text, fontSize: 14.5, letterSpacing: -0.3 }}>{me.empireName}</Text>}
      </Pressable>
      <Pressable onPress={() => router.push('/treasury')} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.chip,
        borderRadius: 999, paddingHorizontal: 11, height: 34 }}>
        {(['gold', 'silver', 'bronze'] as const).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Coin kind={k} size={14} />
            <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 13, color: colors.text }, typo.num]}>{compact(me.stats[k])}</Text>
          </View>
        ))}
      </Pressable>
      <Pressable onPress={() => { setUnread(0); router.push('/notifications'); }} hitSlop={10}
        style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="notifications-outline" size={17} color={colors.text} />
        {unread > 0 && <View style={{ position: 'absolute', right: 8, top: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.text, borderWidth: 1.5, borderColor: colors.bg }} />}
      </Pressable>
    </View>
  );
  if (!translucent) return <View style={{ backgroundColor: colors.bg }}>{body}</View>;
  return (
    <BlurView intensity={40} tint={scheme === 'light' ? 'light' : 'dark'} style={{ backgroundColor: colors.glass, overflow: 'hidden' }}>
      {body}
    </BlurView>
  );
}
