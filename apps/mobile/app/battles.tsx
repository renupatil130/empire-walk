import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { api } from '../src/api/client';
import type { Group } from '../src/api/types';
import { compact, km } from '../src/format';
import { useAuth } from '../src/state/auth';
import { colors, fonts } from '../src/theme';
import { Avatar, Button, Card, Empty, H2, Input, Pill, Progress, Row, Screen, T } from '../src/ui';

export default function Battles() {
  const { me } = useAuth();
  const [battles, setBattles] = useState<any[]>([]);
  const [myGroup, setMyGroup] = useState<{ id: string; leaderId: string } | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Group[]>([]);
  const [metric, setMetric] = useState<'new_cells' | 'distance_m'>('new_cells');

  const load = useCallback(() => {
    api('/battles').then(setBattles).catch(() => {});
    if (me?.groupId) api(`/groups/${me.groupId}`).then(setMyGroup).catch(() => {});
  }, [me?.groupId]);
  useEffect(load, [load]);

  const isLeader = myGroup?.leaderId === me?.id;
  const fmt = (b: any, v: number) => (b.metric === 'distance_m' ? km(v, 1) : `${compact(v)} cells`);

  return (
    <Screen>
      {isLeader && (
        <Card accent={colors.magenta}>
          <H2>Declare war (the friendly kind)</H2>
          <T dim size={13}>Challenge another group. The side that claims more new territory (or walks further) wins XP for everyone.</T>
          <Row gap={6}>
            <Pill label="Territory" active={metric === 'new_cells'} onPress={() => setMetric('new_cells')} color={colors.magenta} />
            <Pill label="Distance" active={metric === 'distance_m'} onPress={() => setMetric('distance_m')} color={colors.magenta} />
          </Row>
          <Input placeholder="Search rival group" value={search} onChangeText={setSearch}
            onSubmitEditing={() => api<Group[]>(`/groups?q=${encodeURIComponent(search)}`).then((g) => setFound(g.filter((x) => x.id !== me?.groupId)))} />
          {found.map((g) => (
            <Row key={g.id} style={{ justifyContent: 'space-between' }}>
              <Row gap={8}><Avatar uri={g.logoUrl} name={g.name} color={g.color} size={30} /><T bold>{g.name}</T></Row>
              <Button title="Challenge" color={colors.magenta} style={{ paddingVertical: 8 }} onPress={async () => {
                try {
                  await api('/battles', { body: { opponentGroupId: g.id, metric, days: 7 } });
                  setFound([]);
                  load();
                } catch (e: any) { Alert.alert('Battle', e?.message); }
              }} />
            </Row>
          ))}
        </Card>
      )}

      {battles.length === 0 && <Empty icon="flash-outline" text="No battles yet. Group leaders can challenge rival groups." />}
      {battles.map((b) => {
        const total = b.scores.reduce((a: number, s: any) => a + s.score, 0) || 1;
        const needsReply = b.status === 'pending' && b.kind === 'group_vs_group' && b.group_b === me?.groupId && isLeader;
        return (
          <Card key={b.id} accent={b.status === 'active' ? colors.magenta : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T bold style={{ flex: 1 }}>{b.title}</T>
              <T size={12} color={b.status === 'active' ? colors.magenta : colors.textMute}>{b.status.toUpperCase()}</T>
            </Row>
            <T mute size={12}>{b.kind === 'city_conquest' ? 'City conquest' : 'Group battle'} · ends {new Date(b.ends_at).toLocaleDateString()} · {b.reward_xp} XP prize</T>
            {b.kind === 'group_vs_group' && b.scores.length === 2 && (
              <View style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={{ fontFamily: fonts.displayBold, color: b.group_a_color }}>{fmt(b, b.scores[0].score)}</Text>
                  <Text style={{ fontFamily: fonts.displayBold, color: b.group_b_color }}>{fmt(b, b.scores[1].score)}</Text>
                </Row>
                <Progress value={b.scores[0].score / total} color={b.group_a_color} height={10} />
              </View>
            )}
            {b.kind === 'city_conquest' && b.scores.slice(0, 5).map((s: any, i: number) => (
              <Row key={s.groupId} style={{ justifyContent: 'space-between' }}><T color={s.color}>{i + 1}. {s.name}</T><T>{fmt(b, s.score)}</T></Row>
            ))}
            {b.status === 'finished' && <T color={colors.gold}>🏆 {b.winner_group_id === b.group_a ? b.group_a_name : b.winner_group_id === b.group_b ? b.group_b_name : b.winner_group_id ? 'Winner decided' : 'Draw'}</T>}
            {needsReply && (
              <Row gap={8}>
                <Button title="Accept" color={colors.magenta} style={{ flex: 1 }} onPress={async () => { await api(`/battles/${b.id}/respond`, { body: { accept: true } }); load(); }} />
                <Button title="Decline" variant="outline" color={colors.textDim} style={{ flex: 1 }} onPress={async () => { await api(`/battles/${b.id}/respond`, { body: { accept: false } }); load(); }} />
              </Row>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
