import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import { Crest } from '../../src/components/heraldry';
import { compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, typo } from '../../src/theme';
import { BigNumber, Card, Empty, Eyebrow, H1, Loading, Pill, Row, Screen, T, Tabs } from '../../src/ui';

type Board = '5k' | 'district' | 'state' | 'national';
const MEDAL = ['#E8B739', '#B9C2D0', '#C9814A'];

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
      <View style={{ gap: 6 }}>
        <Eyebrow>{period === 'week' ? 'This week' : 'This month'}  ·  {scopeName || 'your region'}</Eyebrow>
        <H1 size={42}>Hall of Fame</H1>
      </View>
      <Tabs<Board> value={board} onChange={setBoard} tabs={[
        { key: '5k', label: '5 KM' }, { key: 'district', label: 'District' }, { key: 'state', label: 'State' }, { key: 'national', label: 'National' },
      ]} />
      <Row gap={6} style={{ flexWrap: 'wrap', marginTop: -4 }}>
        <Pill label="Weekly" active={period === 'week'} onPress={() => setPeriod('week')} />
        <Pill label="Monthly" active={period === 'month'} onPress={() => setPeriod('month')} />
        <View style={{ width: 1, height: 20, backgroundColor: colors.hairline, marginHorizontal: 4 }} />
        {board === '5k' ? (
          (['district', 'state', 'national'] as const).map((s) => (
            <Pill key={s} label={s === 'national' ? 'India' : s[0].toUpperCase() + s.slice(1)} active={scope === s} onPress={() => setScope(s)} />
          ))
        ) : (
          <>
            <Pill label="Territory" active={metric === 'territory'} onPress={() => setMetric('territory')} />
            <Pill label="Distance" active={metric === 'distance'} onPress={() => setMetric('distance')} />
            <Pill label={board === 'district' ? 'Rank districts' : 'Rank states'} active={view === 'regions'} onPress={() => setView(view === 'regions' ? 'players' : 'regions')} />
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
        <View style={{ gap: 0 }}>
          {/* Champion */}
          <Pressable onPress={() => router.push(`/user/${podium[0].id}`)}>
            <Card padding={22}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ gap: 4, flex: 1 }}>
                  <Row gap={8}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: MEDAL[0] }} /><Eyebrow>Champion</Eyebrow></Row>
                  <H1 size={30} style={{ marginTop: 6 }}>{podium[0].title}</H1>
                  <T dim size={13}>@{podium[0].username}{podium[0].district ? `  ·  ${podium[0].district}` : ''}</T>
                </View>
                <Crest crest={podium[0].crest} fallbackColor={podium[0].color} size={54} />
              </Row>
              <BigNumber value={fmt(podium[0].value)} size={54} style={{ marginTop: 4 }} />
            </Card>
          </Pressable>
          {podium.length > 1 && (
            <Row gap={10} style={{ marginTop: 10, alignItems: 'stretch' }}>
              {[1, 2].filter((i) => podium[i]).map((i) => {
                const r = podium[i];
                return (
                  <Pressable key={r.id} onPress={() => router.push(`/user/${r.id}`)} style={{ flex: 1 }}>
                    <Card padding={16} style={{ gap: 10 }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Row gap={7}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: MEDAL[i] }} /><T dim size={13} style={typo.num}>No. {i + 1}</T></Row>
                        <Crest crest={r.crest} fallbackColor={r.color} size={26} />
                      </Row>
                      <T bold numberOfLines={1}>{r.title}</T>
                      <Text style={[{ fontFamily: fonts.light, fontSize: 30, letterSpacing: -1, color: colors.text }, typo.num]}>{fmt(r.value)}</Text>
                    </Card>
                  </Pressable>
                );
              })}
            </Row>
          )}
        </View>
      )}

      {rest.map((r: any) => {
        const mine = regionsView ? r.id === data.mine : r.id === me?.id;
        return (
          <Card key={r.id} padding={14} style={mine ? { borderColor: colors.text } : undefined}
            onPress={regionsView ? undefined : () => router.push(`/user/${r.id}`)}>
            <Row gap={12}>
              <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 15, width: 26, color: colors.textMute }, typo.num]}>{r.rank}</Text>
              {regionsView ? null : <Crest crest={r.crest} fallbackColor={r.color} size={30} />}
              <View style={{ flex: 1 }}>
                <T bold numberOfLines={1}>{regionsView ? r.name : r.title}</T>
                <T dim size={12} numberOfLines={1}>{regionsView ? `${r.players} rulers` : `@${r.username}${r.district ? ` · ${r.district}` : ''}`}</T>
              </View>
              <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.text }, typo.num]}>{fmt(r.value)}</Text>
            </Row>
          </Card>
        );
      })}

      {data?.me && !rows.some((r: any) => r.id === me?.id) && (
        <Card padding={14} style={{ borderColor: colors.text }}>
          <Row gap={12}>
            <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 15, width: 26, color: colors.text }, typo.num]}>{data.me.rank}</Text>
            <T bold style={{ flex: 1 }}>You</T>
            <Text style={[{ fontFamily: fonts.bodyMedium, fontSize: 16, color: colors.text }, typo.num]}>{fmt(data.me.value)}</Text>
          </Row>
        </Card>
      )}
    </Screen>
  );
}
