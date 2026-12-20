import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Group } from '../../src/api/types';
import { area, compact, km } from '../../src/format';
import { reconnectRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors } from '../../src/theme';
import { Avatar, Button, Card, Empty, H1, H2, Input, Row, Screen, T } from '../../src/ui';

interface Invite { id: string; group_id: string; group_name: string; logo_url: string | null; color: string; inviter: string }

export default function Groups() {
  const { me, refreshMe } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [query, setQuery] = useState('');

  const load = useCallback(async (q = query) => {
    const qs = new URLSearchParams({ limit: '30', ...(q ? { q } : {}), ...(me?.cityId && !q ? { cityId: me.cityId } : {}) });
    api<Group[]>(`/groups?${qs}`).then(setGroups).catch(() => {});
    api<Invite[]>('/me/invites').then(setInvites).catch(() => {});
  }, [query, me?.cityId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const respond = async (inv: Invite, action: 'accept' | 'decline') => {
    try {
      await api(`/invites/${inv.id}/${action}`, { body: {} });
      if (action === 'accept') {
        await refreshMe();
        reconnectRealtime();
        router.push(`/group/${inv.group_id}`);
      }
      load();
    } catch (e: any) {
      Alert.alert('Invite', e?.message ?? 'Could not respond');
    }
  };

  return (
    <Screen>
      <H1>Group Empires</H1>
      <T dim>Team up with friends or strangers. Every member's walks expand one shared empire.</T>

      {me?.groupId ? (
        <Button title="My group" icon="shield" color={colors.purple} onPress={() => router.push(`/group/${me.groupId}`)} />
      ) : (
        <Button title="Found a group" icon="add-circle" color={colors.purple} onPress={() => router.push('/group/create')} />
      )}

      {invites.length > 0 && (
        <Card accent={colors.gold}>
          <H2>Invitations</H2>
          {invites.map((i) => (
            <Row key={i.id} style={{ justifyContent: 'space-between' }}>
              <Row gap={10} style={{ flex: 1 }}>
                <Avatar uri={i.logo_url} name={i.group_name} color={i.color} size={34} />
                <View style={{ flex: 1 }}><T bold>{i.group_name}</T><T dim size={12}>from {i.inviter}</T></View>
              </Row>
              <Row gap={6}>
                <Button title="Join" onPress={() => respond(i, 'accept')} style={{ paddingVertical: 8 }} />
                <Button title="✕" variant="ghost" color={colors.textDim} onPress={() => respond(i, 'decline')} style={{ paddingVertical: 8 }} />
              </Row>
            </Row>
          ))}
        </Card>
      )}

      <Input placeholder="Search public groups" value={query} onChangeText={setQuery} onSubmitEditing={() => load(query)} returnKeyType="search" />
      <H2>{query ? 'Results' : 'Top groups in your city'}</H2>
      {groups.length === 0 && <Empty icon="people-outline" text="No groups yet. Be the first to found one." />}
      {groups.map((g, i) => (
        <Pressable key={g.id} onPress={() => router.push(`/group/${g.id}`)}>
          <Card accent={g.color}>
            <Row gap={12}>
              <T bold color={colors.textMute} style={{ width: 22 }}>#{i + 1}</T>
              <Avatar uri={g.logoUrl} name={g.name} color={g.color} size={44} />
              <View style={{ flex: 1 }}>
                <T bold>{g.name}</T>
                <T dim size={12}>{g.members ?? 0}/{g.maxMembers} members · {km(g.totalDistanceM, 0)} walked</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T bold color={g.color}>{compact(g.cellsOwned)}</T>
                <T mute size={11}>{area(g.areaM2)}</T>
              </View>
            </Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
