import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Post } from '../../src/api/types';
import { PostCard } from '../../src/components/PostCard';
import { area, compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts } from '../../src/theme';
import { Avatar, Button, Card, H1, H2, Loading, Row, Screen, Stat, T } from '../../src/ui';

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const [u, setU] = useState<any>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const load = useCallback(() => {
    api(`/users/${id}`).then(setU).catch(() => setU(false));
    api<Post[]>(`/users/${id}/posts?limit=10`).then(setPosts).catch(() => {});
  }, [id]);
  useEffect(load, [load]);

  if (u === null) return <Screen><Loading /></Screen>;
  if (u === false) return <Screen><T dim>This empire is private.</T></Screen>;

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Avatar uri={u.avatarUrl} name={u.username} color={u.color} size={88} />
        <H1 style={{ textAlign: 'center' }}>{u.empireName}</H1>
        <T dim>@{u.username}{u.group ? ` · ${u.group.name}` : ''}</T>
        <Text style={{ fontFamily: fonts.bodyMedium, color: colors.textDim, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase' }}>{u.levelTitle}</Text>
        {u.bio ? <T dim style={{ textAlign: 'center' }}>{u.bio}</T> : null}
        <T mute size={12}>{u.followers} followers · {u.following} following</T>
      </View>
      {me?.id !== u.id && (
        <Row gap={8}>
          <Button style={{ flex: 1 }} title={u.isFollowing ? 'Following' : 'Follow'} variant={u.isFollowing ? 'outline' : 'solid'} color={u.color}
            onPress={async () => { await api(`/users/${id}/follow`, { method: u.isFollowing ? 'DELETE' : 'POST' }); load(); }} />
          {me?.groupId && !u.group && <Button title="Invite" variant="outline" color={colors.purple}
            onPress={async () => {
              try { await api(`/groups/${me.groupId}/invites`, { body: { username: u.username } }); Alert.alert('Invite sent'); }
              catch (e: any) { Alert.alert('Invite', e?.message); }
            }} />}
        </Row>
      )}
      <Row gap={8}>
        <Stat label="Territories" value={compact(u.stats.cellsOwned)} color={u.color} icon="grid" />
        <Stat label="Area" value={area(u.stats.areaM2)} color={colors.purple} icon="expand" />
        <Stat label="Distance" value={km(u.stats.totalDistanceM, 0)} icon="footsteps" />
      </Row>
      <Card>
        <H2>Badges</H2>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {u.achievements.map((a: any) => <Text key={a.key} style={{ fontSize: 26 }}>{a.badge}</Text>)}
          {u.achievements.length === 0 && <T mute>No badges yet.</T>}
        </Row>
      </Card>
      <H2>Chronicle</H2>
      {posts.map((p) => <PostCard key={p.id} post={p} />)}
      {me?.id !== u.id && <Button title="Report player" variant="ghost" color={colors.textMute} onPress={() =>
        Alert.alert('Report player', 'Why are you reporting this player?', [
          { text: 'Cheating', onPress: () => api('/reports', { body: { targetUserId: id, reason: 'cheating' } }) },
          { text: 'Harassment', onPress: () => api('/reports', { body: { targetUserId: id, reason: 'harassment' } }) },
          { text: 'Cancel', style: 'cancel' },
        ])} />}
    </Screen>
  );
}
