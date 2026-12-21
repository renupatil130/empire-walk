import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import type { Challenge, Post, Wallet } from '../../src/api/types';
import { ChallengeRow } from '../../src/components/ChallengeRow';
import { Coin, Medallion } from '../../src/components/heraldry';
import { Hud } from '../../src/components/Hud';
import { PostCard } from '../../src/components/PostCard';
import { area, compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, space, typo } from '../../src/theme';
import { useTracker } from '../../src/tracker';
import { BigNumber, Button, Card, Divider, Eyebrow, H1, ListRow, Progress, Row, Section, Stat, StatRow, T } from '../../src/ui';

function until(iso: string) {
  const s = Math.max(0, (new Date(iso).getTime() - Date.now()) / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export default function Throne() {
  const { me, refreshMe } = useAuth();
  const tracker = useTracker();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [feed, setFeed] = useState<Post[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [c, f, w] = await Promise.all([
      api<Challenge[]>('/challenges').catch(() => []),
      api<Post[]>('/feed?limit=15').catch(() => []),
      api<Wallet>('/me/wallet').catch(() => null),
      refreshMe(),
    ]);
    setChallenges(c);
    setFeed(f);
    setWallet(w);
  }, [refreshMe]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!me) return null;
  const p = me.progress;
  const daily = challenges.filter((c) => c.period === 'daily').slice(0, 3);
  const place = me.region ? `${me.region.district}, ${me.region.state}` : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Hud bare />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space(5), paddingTop: space(4), gap: space(4), paddingBottom: 140 }}
        refreshControl={<RefreshControl tintColor={colors.text} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {/* ── Hero ── */}
        <View style={{ gap: 6 }}>
          <Eyebrow>{me.levelTitle}{place ? `  ·  ${place}` : ''}</Eyebrow>
          <H1 size={46}>{me.empireName}</H1>
          <T dim size={14}>{me.title ? `${me.title}  ·  ` : ''}@{me.username}</T>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space(4) }}>
          <View>
            <BigNumber value={compact(me.stats.cellsOwned)} size={96} />
            <T dim size={14} style={{ marginTop: -2 }}>territories held</T>
          </View>
          <Pressable onPress={() => router.push('/achievements')} style={{ alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <Medallion level={me.level} progress={p?.overall ?? 1} size={60} />
            <T mute size={12}>Level</T>
          </Pressable>
        </View>

        <Divider />
        <StatRow>
          <Stat label="Realm" value={area(me.stats.areaM2)} />
          <Stat label="Marched" value={km(me.stats.totalDistanceM, 0)} />
          <Stat label="Tribute" value={compact(me.stats.contributionPoints)} />
        </StatRow>
        <Divider />

        {p ? (
          <View style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T size={14}>Next rank  <T size={14} dim>{p.next.title}</T></T>
              <T size={14} style={typo.num}>{Math.round(p.overall * 100)}%</T>
            </Row>
            <Progress value={p.overall} />
            <T mute size={12.5} style={typo.num}>
              {compact(me.stats.xp)}/{compact(p.next.requires.xp)} XP  ·  {me.stats.cellsOwned}/{p.next.requires.cells} land  ·  {km(me.stats.totalDistanceM, 0)}/{p.next.requires.distanceKm} km
            </T>
          </View>
        ) : <T dim>You hold the highest dynasty rank.</T>}

        <Button
          style={{ marginTop: space(2) }}
          title={tracker.status === 'tracking' ? `Marching · ${km(tracker.distanceM)} · +${tracker.newCellsPreview} land` : 'March out & conquer'}
          size="lg"
          onPress={() => router.push('/(tabs)/map')}
        />

        {/* ── Treasury ── */}
        <Section title="Treasury" action="Open" onAction={() => router.push('/treasury')} />
        <Card onPress={() => router.push('/treasury')} padding={space(5)}>
          <StatRow>
            {(['gold', 'silver', 'bronze'] as const).map((k) => (
              <Stat key={k} label={k[0].toUpperCase() + k.slice(1)} value={compact(me.stats[k])} size={28} iconNode={<Coin kind={k} size={12} />} />
            ))}
          </StatRow>
          {wallet && (
            <>
              <Divider style={{ marginTop: space(2) }} />
              <Row style={{ justifyContent: 'space-between' }}>
                <T size={13} dim>{wallet.schedule.goldLive ? `Gold rush live · ends in ${until(wallet.schedule.goldEndsAt!)}` : `Next gold rush in ${until(wallet.schedule.nextGoldAt)}`}</T>
                <T size={13} style={typo.num}>₹{(wallet.cashValuePaise / 100).toFixed(0)}</T>
              </Row>
            </>
          )}
        </Card>

        {/* ── Shortcuts ── */}
        <Section title="Empire" />
        <Card padding={0} style={{ paddingHorizontal: space(5), gap: 0 }}>
          <ListRow icon="flash-outline" title="Wars" subtitle="Battles for contested land" onPress={() => router.push('/battles')} />
          <ListRow icon="ribbon-outline" title="Honours" subtitle="Achievements and titles" onPress={() => router.push('/achievements')} />
          <ListRow icon="bag-outline" title="Bazaar" subtitle="Shop offers and gift coupons" onPress={() => router.push('/treasury?tab=offers')} />
          <ListRow icon="person-outline" title="Ruler" subtitle="Profile, crest and settings" onPress={() => router.push('/(tabs)/profile')} last />
        </Card>

        <Section title="Today's decrees" action="See all" onAction={() => router.push('/challenges')} />
        <Card>
          {daily.length === 0 ? <T dim>No decrees today.</T> : daily.map((c, i) => (
            <View key={c.id} style={{ gap: space(3) }}>
              {i > 0 && <Divider />}
              <ChallengeRow c={c} />
            </View>
          ))}
        </Card>

        <Section title="Chronicle" />
        {feed.length === 0 ? <T dim>Follow other rulers to read of their conquests here.</T> : feed.map((x) => <PostCard key={x.id} post={x} />)}
      </ScrollView>
    </SafeAreaView>
  );
}
