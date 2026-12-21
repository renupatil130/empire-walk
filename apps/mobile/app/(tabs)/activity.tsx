import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Session } from '../../src/api/types';
import { compact, duration, km, pace } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts } from '../../src/theme';
import { getAutoDetect, setAutoDetect } from '../../src/tracker';
import { Card, H1, H2, Pill, Row, Screen, Stat, T } from '../../src/ui';

type Range = 'daily' | 'weekly' | 'monthly';
interface Bucket { bucket: string; distance_m: number; walk_m: number; run_m: number; steps: number; calories: number; active_s: number; new_cells: number }

function Bars({ data, range }: { data: Bucket[]; range: Range }) {
  const max = Math.max(1, ...data.map((d) => d.distance_m));
  const label = (iso: string) => {
    const d = new Date(iso);
    return range === 'monthly' ? d.toLocaleString(undefined, { month: 'short' }) : `${d.getDate()}/${d.getMonth() + 1}`;
  };
  if (!data.length) return <T mute>No activity in this period yet.</T>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 150, gap: 4 }}>
      {data.map((d) => (
        <View key={d.bucket} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <View style={{ width: '100%', height: 120, justifyContent: 'flex-end' }}>
            <View style={{ height: `${(d.run_m / max) * 100}%`, backgroundColor: colors.magenta, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
            <View style={{ height: `${(d.walk_m / max) * 100}%`, backgroundColor: colors.cyan, borderTopLeftRadius: d.run_m ? 0 : 4, borderTopRightRadius: d.run_m ? 0 : 4 }} />
          </View>
          <T mute size={9}>{label(d.bucket)}</T>
        </View>
      ))}
    </View>
  );
}

export default function Activity() {
  const { me } = useAuth();
  const [range, setRange] = useState<Range>('daily');
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [auto, setAuto] = useState(false);

  const load = useCallback(() => {
    api<Bucket[]>(`/me/activity?range=${range}`).then(setBuckets).catch(() => {});
    api<Session[]>('/sessions?limit=20').then(setSessions).catch(() => {});
  }, [range]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { getAutoDetect().then(setAuto); }, []);

  if (!me) return null;
  const s = me.stats;
  const period = buckets.reduce((a, b) => ({
    d: a.d + b.distance_m, steps: a.steps + b.steps, cal: a.cal + b.calories, t: a.t + b.active_s, cells: a.cells + b.new_cells,
  }), { d: 0, steps: 0, cal: 0, t: 0, cells: 0 });

  return (
    <Screen>
      <H1>Campaigns</H1>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Stat label="Walked" value={km(s.walkDistanceM, 1)} icon="walk" />
        <Stat label="Ran" value={km(s.runDistanceM, 1)} icon="flash" color={colors.magenta} />
        <Stat label="Steps" value={compact(s.totalSteps)} icon="footsteps" color={colors.lime} />
      </Row>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Stat label="Calories*" value={compact(s.caloriesKcal)} icon="flame" color={colors.orange} />
        <Stat label="Active" value={duration(s.activeTimeS)} icon="time" color={colors.purple} />
        <Stat label="Streak" value={`${s.streakDays}d`} icon="calendar" color={colors.gold} />
      </Row>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2>Marches</H2>
          <Row gap={6}>
            {(['daily', 'weekly', 'monthly'] as Range[]).map((r) => <Pill key={r} label={r[0].toUpperCase() + r.slice(1)} active={range === r} onPress={() => setRange(r)} />)}
          </Row>
        </Row>
        <Bars data={buckets} range={range} />
        <Row gap={14}>
          <Row gap={4}><View style={{ width: 10, height: 10, backgroundColor: colors.cyan, borderRadius: 2 }} /><T dim size={12}>Walk</T></Row>
          <Row gap={4}><View style={{ width: 10, height: 10, backgroundColor: colors.magenta, borderRadius: 2 }} /><T dim size={12}>Run</T></Row>
        </Row>
        <T dim size={13}>This period: {km(period.d, 1)} · {compact(period.steps)} steps · {compact(period.cal)} kcal · {duration(period.t)} · +{period.cells} territories</T>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T bold>Auto-detect walks</T>
            <T dim size={12}>Starts tracking when you walk or run for ~2 minutes. Needs "Always" location access.</T>
          </View>
          <Switch
            value={auto}
            trackColor={{ true: colors.cyan, false: colors.border }}
            onValueChange={async (v) => {
              try {
                await setAutoDetect(v);
                setAuto(v);
              } catch (e: any) {
                Alert.alert('Auto-detect', e?.message ?? 'Could not change this setting');
              }
            }}
          />
        </Row>
      </Card>

      <H2>Chronicle of marches</H2>
      {sessions.length === 0 && <T mute>Your walks and runs will show up here.</T>}
      {sessions.map((x) => (
        <Pressable key={x.id} onPress={() => router.push(`/session/${x.id}`)}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={10}>
                <Ionicons name={x.activityType === 'run' ? 'flash' : 'walk'} size={22} color={x.activityType === 'run' ? colors.magenta : colors.cyan} />
                <View>
                  <T bold>{km(x.distanceM)} {x.activityType}</T>
                  <T dim size={12}>{new Date(x.startedAt).toLocaleString()} · {pace(x.avgSpeedMps)}</T>
                </View>
              </Row>
              <View style={{ alignItems: 'flex-end' }}>
                {x.status === 'verified' ? <T bold color={colors.lime} style={{ fontFamily: fonts.displayBold }}>+{x.newCells}</T>
                  : <T size={12} color={x.status === 'flagged' ? colors.gold : colors.danger}>{x.status === 'flagged' ? 'In review' : 'Not counted'}</T>}
                <T mute size={11}>{x.status === 'verified' ? 'territories' : ''}</T>
              </View>
            </Row>
          </Card>
        </Pressable>
      ))}
      <T mute size={11}>*Calories are estimates based on distance and your weight.</T>
    </Screen>
  );
}
