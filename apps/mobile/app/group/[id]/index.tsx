import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '../../../src/api/client';
import type { GroupDetail } from '../../../src/api/types';
import { ago, area, compact, km } from '../../../src/format';
import { onRealtime, reconnectRealtime } from '../../../src/realtime';
import { useAuth } from '../../../src/state/auth';
import { colors, fonts, typo } from '../../../src/theme';
import { Avatar, Button, Card, Divider, H1, H2, Input, Loading, Row, Screen, Stat, StatRow, T } from '../../../src/ui';
import { Crest } from '../../../src/components/heraldry';

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me, refreshMe } = useAuth();
  const [g, setG] = useState<GroupDetail | null>(null);
  const [activity, setActivity] = useState<any[]>([]);
  const [invitee, setInvitee] = useState('');

  const load = useCallback(() => {
    api<GroupDetail>(`/groups/${id}`).then(setG).catch(() => {});
    api(`/groups/${id}/activity?limit=20`).then(setActivity).catch(() => {});
  }, [id]);
  useEffect(load, [load]);
  useEffect(() => onRealtime('group:activity', (e) => { if (e.groupId === id) load(); }), [id, load]);

  if (!g) return <Screen><Loading /></Screen>;
  const isLeader = g.leaderId === me?.id;
  const act = (fn: () => Promise<unknown>, after?: () => void) => async () => {
    try {
      await fn();
      after?.();
      load();
    } catch (e: any) {
      Alert.alert('Group', e?.message ?? 'Something went wrong');
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Pressable disabled={!isLeader} onPress={() => router.push(`/crest?groupId=${id}`)}>
          <Crest crest={g.crest} fallbackColor={g.color} size={110} />
        </Pressable>
        <H1 size={40} style={{ textAlign: 'center', marginTop: 6 }}>{g.name}</H1>
        {g.description ? <T dim style={{ textAlign: 'center', fontFamily: fonts.serifItalic, fontSize: 18 }}>“{g.description}”</T> : null}
        <T mute size={12.5}>Rank {g.rank} · {g.isPublic ? 'Public' : 'Invite only'} · {g.memberList.length}/{g.maxMembers} members</T>
      </View>

      <Divider />
      <StatRow>
        <Stat label="Territory" value={compact(g.cellsOwned)} />
        <Stat label="Area" value={area(g.areaM2)} />
        <Stat label="Distance" value={km(g.totalDistanceM, 0)} />
      </StatRow>
      <Divider />

      {!g.isMember && !me?.groupId && (
        <Button title="Swear allegiance" size="lg" onPress={act(() => api(`/groups/${id}/join`, { body: {} }), async () => { await refreshMe(); reconnectRealtime(); })} />
      )}

      {g.isMember && <Button title="Open war council" icon="chatbubble-outline" onPress={() => router.push(`/group/${id}/chat`)} />}

      {g.isMember && (
        <Card>
          <H2>Invite a player</H2>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Input placeholder="username" value={invitee} onChangeText={setInvitee} autoCapitalize="none" /></View>
            <Button title="Invite" onPress={act(() => api(`/groups/${id}/invites`, { body: { username: invitee } }), () => { setInvitee(''); Alert.alert('Invite sent'); })} />
          </Row>
        </Card>
      )}

      <Card>
        <H2>Members and contribution</H2>
        {g.memberList.map((m) => {
          const share = g.cellsOwned ? m.cellsClaimed / g.cellsOwned : 0;
          return (
            <Pressable key={m.userId} onPress={() => router.push(`/user/${m.userId}`)} onLongPress={() => {
              if (!isLeader || m.userId === me?.id) return;
              Alert.alert(`Remove ${m.username}?`, undefined, [{ text: 'Cancel' }, { text: 'Remove', style: 'destructive', onPress: act(() => api(`/groups/${id}/members/${m.userId}`, { method: 'DELETE' })) }]);
            }}>
              <Row gap={10} style={{ paddingVertical: 4 }}>
                <Avatar uri={m.avatarUrl} name={m.username} color={m.color} size={34} />
                <View style={{ flex: 1 }}>
                  <T bold>{m.username}{m.role === 'leader' ? ' 👑' : ''}</T>
                  <T dim size={12}>{km(m.distanceM, 1)} · {m.cellsClaimed} cells · {compact(m.xp)} XP</T>
                </View>
                <T bold style={typo.num}>{Math.round(share * 100)}%</T>
              </Row>
            </Pressable>
          );
        })}
      </Card>

      {isLeader && <Button title="Declare war" icon="flash-outline" variant="outline" onPress={() => router.push('/battles')} />}

      <Card>
        <H2>Activity</H2>
        {activity.length === 0 && <T mute>No walks yet. Lead by example!</T>}
        {activity.map((a) => (
          <Row key={a.id} gap={8}>
            <T dim size={12} style={{ width: 34 }}>{ago(a.ended_at)}</T>
            <T style={{ flex: 1 }}>{a.username} {a.activity_type === 'run' ? 'ran' : 'walked'} {km(a.distance_m, 1)}{a.new_cells ? ` · +${a.new_cells} cells` : ''}</T>
          </Row>
        ))}
      </Card>

      {g.isMember && (
        <Button title="Leave group" variant="ghost" color={colors.danger} onPress={() => Alert.alert('Leave group?', isLeader ? 'Leadership passes to the top member. If you are the last member the group is disbanded.' : 'Your territory stays yours but no longer counts for this group.', [
          { text: 'Cancel' },
          { text: 'Leave', style: 'destructive', onPress: act(() => api(`/groups/${id}/leave`, { body: {} }), async () => { await refreshMe(); reconnectRealtime(); router.back(); }) },
        ])} />
      )}
      {!g.isMember && (
        <Button title="Report group" variant="ghost" color={colors.textMute} onPress={act(() => api('/reports', { body: { targetGroupId: id, reason: 'inappropriate' } }), () => Alert.alert('Thanks', 'Our moderators will review it.'))} />
      )}
    </Screen>
  );
}
