import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { area, compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts } from '../../src/theme';
import { Avatar, Card, Empty, H1, Pill, Row, Screen, T } from '../../src/ui';

type Board = 'empires' | 'groups' | 'walkers' | 'runners' | 'visited' | 'xp';
const BOARDS: { key: Board; label: string }[] = [
  { key: 'empires', label: 'Biggest empires' }, { key: 'groups', label: 'Group empires' }, { key: 'walkers', label: 'Walkers' },
  { key: 'runners', label: 'Runners' }, { key: 'visited', label: 'Most visited' }, { key: 'xp', label: 'XP' },
];
const MEDAL = [colors.gold, '#C0C8E0', '#E08A4A'];

export default function Leaderboard() {
  const { me } = useAuth();
  const [board, setBoard] = useState<Board>('empires');
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('week');
  const [cityId, setCityId] = useState<string | null>(me?.cityId ?? null);
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [data, setData] = useState<any>(null);

  useEffect(() => { api('/cities').then(setCities).catch(() => {}); }, []);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ period: board === 'visited' ? 'all' : period, ...(cityId ? { cityId } : {}) });
    api(`/leaderboards/${board}?${qs}`).then(setData).catch(() => setData(null));
  }, [board, period, cityId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const fmt = (v: number) => (data?.unit === 'm' ? km(v, 1) : data?.unit === 'cells' ? `${compact(v)} cells` : compact(v));

  return (
    <Screen>
      <H1>Rankings</H1>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {BOARDS.map((b) => <Pill key={b.key} label={b.label} active={board === b.key} onPress={() => setBoard(b.key)} />)}
      </ScrollView>
      <Row gap={6}>
        {(['week', 'month', 'all'] as const).map((p) => <Pill key={p} color={colors.purple} label={p === 'all' ? 'All time' : `This ${p}`} active={period === p} onPress={() => setPeriod(p)} />)}
      </Row>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Pill color={colors.gold} label="🌍 Global" active={!cityId} onPress={() => setCityId(null)} />
        {cities.map((c) => <Pill key={c.id} color={colors.gold} label={c.name} active={cityId === c.id} onPress={() => setCityId(c.id)} />)}
      </ScrollView>

      {data?.myRank ? <Card accent={colors.cyan}><T>Your rank: <Text style={{ fontFamily: fonts.display, color: colors.cyan }}>#{data.myRank}</Text></T></Card> : null}

      {!data?.rows?.length ? <Empty icon="trophy-outline" text="No rankings yet for this selection. Go claim the top spot!" /> : null}
      {data?.rows?.map((r: any) => (
        <Pressable key={r.id} onPress={() => router.push(board === 'groups' ? `/group/${r.id}` : `/user/${r.id}`)}>
          <Card accent={r.rank <= 3 ? MEDAL[r.rank - 1] : r.id === me?.id ? colors.cyan : undefined}>
            <Row gap={12}>
              <Text style={{ fontFamily: fonts.display, fontSize: 16, width: 34, color: r.rank <= 3 ? MEDAL[r.rank - 1] : colors.textMute }}>{r.rank}</Text>
              <Avatar uri={r.avatar_url} name={r.title} color={r.color} size={40} />
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1}>{r.title}</T>
                {r.username ? <T dim size={12}>@{r.username}{r.levelTitle ? ` · ${r.levelTitle}` : ''}</T> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T bold color={r.color}>{fmt(r.value)}</T>
                {r.areaM2 ? <T mute size={11}>{area(r.areaM2)}</T> : null}
              </View>
            </Row>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
