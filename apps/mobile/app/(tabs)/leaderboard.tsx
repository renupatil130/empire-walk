import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { Glow, Crest } from '../../src/components/heraldry';
import { compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, glow } from '../../src/theme';
import { Card, Empty, H1, Loading, Pill, Row, Screen, T, Tabs } from '../../src/ui';

type Board = '5k' | 'district' | 'state' | 'national';
const MEDAL = [colors.goldLight, '#D6DCE6', '#D08A4E'];

const fiveK = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function HallOfFame() {
  const { me } = useAuth();
  const [board, setBoard] = useState<Board>('5k');
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [metric, setMetric] = useState<'territory' | 'distance'>('territory');
  const [view, setView] = useState<'players' | 'regions'>('players');
  const [scope, setScope] = useState<'district' | 'state' | 'national'>('national');
  const [data, setData] = useState<any>(null);

  const load = useCallback(() => {
    setData(null);
    const qs = new URLSearchParams({ board, period, metric, view: board === '5k' ? 'players' : view, scope });
    api(`/rankings?${qs}`).then(setData).catch(() => setData({ rows: [] }));
  }, [board, period, metric, view, scope]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const fmt = (v: number) => (data?.unit === 's' ? fiveK(v) : data?.unit === 'm' ? km(v, 1) : `${compact(v)} land`);
  const regionsView = board !== '5k' && view === 'regions';
  const rows: any[] = data?.rows ?? [];
  const podium = !regionsView ? rows.slice(0, 3) : [];
  const rest = regionsView ? rows : rows.slice(3);
  const scopeName = data?.region?.name ?? (board === 'national' || scope === 'national' ? 'India' : '');

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <H1>Hall of Fame</H1>
        <T dim size={13}>{period === 'week' ? 'This week' : 'This month'} · {scopeName || 'your region'}</T>
      </View>
      <Tabs<Board> value={board} onChange={setBoard} tabs={[
        { key: '5k', label: '5 KM' }, { key: 'district', label: 'District' }, { key: 'state', label: 'State' }, { key: 'national', label: 'National' },
      ]} />
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <Pill label="Weekly" active={period === 'week'} onPress={() => setPeriod('week')} />
        <Pill label="Monthly" active={period === 'month'} onPress={() => setPeriod('month')} />
        <View style={{ width: 8 }} />
        {board === '5k' ? (
          (['district', 'state', 'national'] as const).map((s) => (
            <Pill key={s} color={colors.royal} label={s === 'national' ? 'India' : s} active={scope === s} onPress={() => setScope(s)} />
          ))
        ) : (
          <>
            <Pill color={colors.royal} label="Territory" active={metric === 'territory'} onPress={() => setMetric('territory')} />
            <Pill color={colors.royal} label="Distance" active={metric === 'distance'} onPress={() => setMetric('distance')} />
            <Pill color={colors.jade} label={board === 'district' ? 'Rank districts' : 'Rank states'} active={view === 'regions'} onPress={() => setView(view === 'regions' ? 'players' : 'regions')} />
          </>
        )}
      </Row>
      {board === '5k' && <T mute size={12}>Fastest continuous 5 km inside a verified run or walk. GPS-verified, no treadmills.</T>}

      {!data ? <Loading /> : data.needsRegion ? (
        <Empty icon="location-outline" text="March at least once inside India so we know your district and state." />
      ) : rows.length === 0 ? (
        <Empty icon="trophy-outline" text={board === '5k' ? 'No 5 km records yet this period. Be the first!' : 'No conquests yet this period. Claim the top spot!'} />
      ) : null}

      {podium.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 10, marginTop: 8 }}>
          {[1, 0, 2].filter((i) => podium[i]).map((i) => {
            const r = podium[i];
            const h = i === 0 ? 118 : i === 1 ? 92 : 76;
            return (
              <Pressable key={r.id} onPress={() => router.push(`/user/${r.id}`)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <Glow size={i === 0 ? 62 : 50} color={MEDAL[i]} strength={i === 0 ? 0.6 : 0.35}><Crest crest={r.crest} fallbackColor={r.color} size={i === 0 ? 62 : 50} /></Glow>
                <T bold numberOfLines={1} size={13}>{r.title}</T>
                <LinearGradient colors={[MEDAL[i] + '55', '#0B0910']} style={{ width: '100%', height: h, borderWidth: 1, borderColor: MEDAL[i], borderRadius: 3, alignItems: 'center', paddingTop: 10, gap: 4 }}>
                  <Text style={{ fontFamily: fonts.number, fontSize: 30, color: MEDAL[i] }}>{i + 1}</Text>
                  <Text style={{ fontFamily: fonts.number, fontSize: 16, color: colors.text }}>{fmt(r.value)}</Text>
                </LinearGradient>
              </Pressable>
            );
          })}
        </View>
      )}

      {rest.map((r: any) => {
        const mine = regionsView ? r.id === data.mine : r.id === me?.id;
        return (
          <Card key={r.id} accent={mine ? colors.gold : undefined} padding={12}
            onPress={regionsView ? undefined : () => router.push(`/user/${r.id}`)}>
            <Row gap={12}>
              <Text style={{ fontFamily: fonts.number, fontSize: 18, width: 30, color: colors.textMute }}>{r.rank}</Text>
              {regionsView ? null : <Crest crest={r.crest} fallbackColor={r.color} size={30} />}
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1}>{regionsView ? r.name : r.title}</T>
                <T dim size={12} numberOfLines={1}>{regionsView ? `${r.players} rulers` : `@${r.username}${r.district ? ` · ${r.district}` : ''}`}</T>
              </View>
              <Text style={{ fontFamily: fonts.number, fontSize: 17, color: colors.goldLight }}>{fmt(r.value)}</Text>
            </Row>
          </Card>
        );
      })}

      {data?.me && !rows.some((r: any) => r.id === me?.id) && (
        <Card accent={colors.gold} padding={12}>
          <Row gap={12}>
            <Text style={{ fontFamily: fonts.number, fontSize: 18, width: 30, color: colors.gold }}>{data.me.rank}</Text>
            <T bold style={{ flex: 1 }}>You</T>
            <Text style={{ fontFamily: fonts.number, fontSize: 17, color: colors.goldLight }}>{fmt(data.me.value)}</Text>
          </Row>
        </Card>
      )}
    </Screen>
  );
}
