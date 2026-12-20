import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../src/api/client';
import { ago } from '../src/format';
import { colors } from '../src/theme';
import { Card, Empty, Row, Screen, T } from '../src/ui';

const ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  territory_contribution: 'people', empire_grew: 'expand', achievement: 'medal', level_up: 'trending-up', follow: 'person-add',
  like: 'heart', comment: 'chatbubble', group_invite: 'mail', group_join: 'enter', battle_challenge: 'flash', battle_start: 'flash',
  battle_end: 'trophy', challenge_complete: 'checkmark-circle', session_review: 'hourglass', session_rejected: 'alert-circle',
  session_approved: 'checkmark-done',
};

export default function Notifications() {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    api('/notifications?limit=50').then((r) => setItems(r.items)).catch(() => setItems([]));
    api('/notifications/read', { body: {} }).catch(() => {});
  }, []);

  const open = (n: any) => {
    const d = n.data ?? {};
    if (d.sessionId) router.push(`/session/${d.sessionId}`);
    else if (d.groupId) router.push(n.type === 'group_invite' ? '/(tabs)/groups' : `/group/${d.groupId}`);
    else if (d.battleId) router.push('/battles');
    else if (d.postId) router.push(`/post/${d.postId}`);
    else if (d.userId || d.visitorId) router.push(`/user/${d.userId ?? d.visitorId}`);
  };

  return (
    <Screen>
      {items?.length === 0 && <Empty icon="notifications-off-outline" text="Nothing yet. Go expand your empire!" />}
      {items?.map((n) => (
        <Pressable key={n.id} onPress={() => open(n)}>
          <Card accent={n.read_at ? undefined : colors.cyan}>
            <Row gap={12}>
              <Ionicons name={ICON[n.type] ?? 'notifications'} size={22} color={colors.cyan} />
              <View style={{ flex: 1 }}>
                <T bold>{n.title}</T>
                <T dim size={13}>{n.body}</T>
              </View>
              <T mute size={11}>{ago(n.created_at)}</T>
            </Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
