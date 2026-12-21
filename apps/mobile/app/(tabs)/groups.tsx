import type { ChatMessage } from '@empire/shared';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Group, GroupDetail } from '../../src/api/types';
import { Glow, Crest } from '../../src/components/heraldry';
import { area, compact, km } from '../../src/format';
import { reconnectRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, glow } from '../../src/theme';
import { Button, Card, Empty, H1, Input, Row, Screen, Section, Stat, T } from '../../src/ui';

interface Invite { id: string; group_id: string; group_name: string; logo_url: string | null; color: string; inviter: string }

export default function Alliance() {
  const { me, refreshMe } = useAuth();
  const [mine, setMine] = useState<GroupDetail | null>(null);
  const [council, setCouncil] = useState<ChatMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [query, setQuery] = useState('');

  const load = useCallback(async (q = query) => {
    if (me?.groupId) {
      api<GroupDetail>(`/groups/${me.groupId}`).then(setMine).catch(() => setMine(null));
      api<ChatMessage[]>(`/groups/${me.groupId}/messages?limit=4`).then(setCouncil).catch(() => {});
      api<{ unread: number }>('/me/chat-unread').then((r) => setUnread(r.unread)).catch(() => {});
    } else setMine(null);
    const qs = new URLSearchParams({ limit: '30', ...(q ? { q } : me?.region ? { districtId: me.region.districtId } : {}) });
    api<Group[]>(`/groups?${qs}`).then(setGroups).catch(() => {});
    api<Invite[]>('/me/invites').then(setInvites).catch(() => {});
  }, [query, me?.groupId, me?.region]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const respond = async (inv: Invite, action: 'accept' | 'decline') => {
    try {
      await api(`/invites/${inv.id}/${action}`, { body: {} });
      if (action === 'accept') {
        await refreshMe();
        reconnectRealtime();
      }
      load();
    } catch (e: any) {
      Alert.alert('Invitation', e?.message ?? 'Could not respond');
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <H1>Alliances</H1>
        <T dim size={13}>Swear allegiance. Every member's march expands one shared empire.</T>
      </View>

      {mine ? (
        <Card accent={mine.color} title="Your alliance">
          <Pressable onPress={() => router.push(`/group/${mine.id}`)}>
            <Row gap={14}>
              <Glow size={64} strength={0.4}><Crest crest={mine.crest} fallbackColor={mine.color} size={64} /></Glow>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.display, fontSize: 19, color: colors.text }}>{mine.name}</Text>
                <T dim size={12}>Rank #{mine.rank} · {mine.memberList.length} sworn · {mine.district ?? 'Roaming'}</T>
                {mine.description ? <T mute size={12} numberOfLines={1}>“{mine.description}”</T> : null}
              </View>
            </Row>
          </Pressable>
          <Row gap={8}>
            <Stat label="Land" value={compact(mine.cellsOwned)} icon="grid" color={mine.color} />
            <Stat label="Realm" value={area(mine.areaM2)} icon="expand" color={colors.royal} />
            <Stat label="Marched" value={km(mine.totalDistanceM, 0)} icon="footsteps" />
          </Row>
          <Button title={unread ? `War Council · ${unread} new` : 'Enter War Council'} icon="chatbubbles" color={unread ? colors.crimson : colors.gold}
            onPress={() => router.push(`/group/${mine.id}/chat`)} />
          {council.length > 0 && (
            <View style={{ gap: 6, borderTopWidth: 1, borderColor: colors.goldDark, paddingTop: 10 }}>
              {council.slice(-3).map((m) => (
                <T key={m.id} size={13} dim numberOfLines={1}>
                  {m.kind === 'system' ? '⚜ ' : m.kind === 'rally' ? '⚑ ' : ''}
                  {m.user ? <Text style={{ fontFamily: fonts.bodyBold, color: m.user.color }}>{m.user.username}: </Text> : null}
                  {m.body}
                </T>
              ))}
            </View>
          )}
        </Card>
      ) : (
        <Button title="Found an alliance" icon="flag" onPress={() => router.push('/group/create')} />
      )}

      {invites.length > 0 && (
        <Card accent={colors.gold} title="Envoys at your gate">
          {invites.map((i) => (
            <Row key={i.id} style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}><T bold>{i.group_name}</T><T dim size={12}>invited by {i.inviter}</T></View>
              <Row gap={6}>
                <Button title="Swear in" size="sm" onPress={() => respond(i, 'accept')} />
                <Button title="Refuse" size="sm" variant="outline" color={colors.textMute} onPress={() => respond(i, 'decline')} />
              </Row>
            </Row>
          ))}
        </Card>
      )}

      <Section title={query ? 'Search results' : me?.region ? `Alliances of ${me.region.district}` : 'Alliances'} />
      <Input placeholder="Search alliances by name" value={query} onChangeText={setQuery} onSubmitEditing={() => load(query)} returnKeyType="search" />
      {groups.length === 0 && <Empty icon="shield-outline" text="No alliances here yet. Found the first and recruit rulers nearby from the War Map." />}
      {groups.filter((g) => g.id !== mine?.id).map((g, i) => (
        <Card key={g.id} padding={12} onPress={() => router.push(`/group/${g.id}`)}>
          <Row gap={12}>
            <Text style={{ fontFamily: fonts.number, fontSize: 17, color: colors.textMute, width: 24 }}>{i + 1}</Text>
            <Crest crest={g.crest} fallbackColor={g.color} size={40} />
            <View style={{ flex: 1 }}>
              <T bold>{g.name}</T>
              <T dim size={12}>{g.members ?? 0}/{g.maxMembers} sworn · {km(g.totalDistanceM, 0)} marched</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: fonts.number, fontSize: 17, color: colors.goldLight }}>{compact(g.cellsOwned)}</Text>
              <T mute size={11}>{area(g.areaM2)}</T>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
