import type { ChatMessage } from '@empire/shared';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Group, GroupDetail } from '../../src/api/types';
import { Crest } from '../../src/components/heraldry';
import { area, compact, km } from '../../src/format';
import { reconnectRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, typo } from '../../src/theme';
import { Button, Card, Divider, Empty, Eyebrow, H1, Input, Row, Screen, Section, Stat, StatRow, T } from '../../src/ui';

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
      <View style={{ gap: 6 }}>
        <Eyebrow>{me?.region ? me.region.district : 'Alliances'}</Eyebrow>
        <H1 size={42}>Alliance</H1>
        <T dim size={14}>Every member's march expands one shared empire.</T>
      </View>

      {mine ? (
        <Card title="Your alliance" padding={22}>
          <Pressable onPress={() => router.push(`/group/${mine.id}`)}>
            <Row gap={14}>
              <View style={{ flex: 1, gap: 4 }}>
                <H1 size={32}>{mine.name}</H1>
                <T dim size={13}>Rank {mine.rank}  ·  {mine.memberList.length} sworn  ·  {mine.district ?? 'Roaming'}</T>
                {mine.description ? <T mute size={13} numberOfLines={1} style={{ fontFamily: fonts.serifItalic, fontSize: 16 }}>“{mine.description}”</T> : null}
              </View>
              <Crest crest={mine.crest} fallbackColor={mine.color} size={56} />
            </Row>
          </Pressable>
          <Divider style={{ marginVertical: 4 }} />
          <StatRow>
            <Stat label="Land" value={compact(mine.cellsOwned)} />
            <Stat label="Realm" value={area(mine.areaM2)} />
            <Stat label="Marched" value={km(mine.totalDistanceM, 0)} />
          </StatRow>
          <Divider style={{ marginVertical: 4 }} />
          <Button title={unread ? `War council · ${unread} new` : 'Open war council'} icon="chatbubble-outline"
            onPress={() => router.push(`/group/${mine.id}/chat`)} />
          {council.length > 0 && (
            <View style={{ gap: 8, paddingTop: 4 }}>
              {council.slice(-3).map((m) => (
                <T key={m.id} size={13} dim numberOfLines={1}>
                  {m.user ? <Text style={{ fontFamily: fonts.bodyBold, color: colors.text }}>{m.user.username}  </Text> : null}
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
        <Card title="Invitations">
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
            <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.textMute, width: 22 }, typo.num]}>{i + 1}</Text>
            <Crest crest={g.crest} fallbackColor={g.color} size={34} />
            <View style={{ flex: 1 }}>
              <T bold>{g.name}</T>
              <T dim size={12}>{g.members ?? 0}/{g.maxMembers} sworn · {km(g.totalDistanceM, 0)} marched</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.text }, typo.num]}>{compact(g.cellsOwned)}</Text>
              <T mute size={11}>{area(g.areaM2)}</T>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
