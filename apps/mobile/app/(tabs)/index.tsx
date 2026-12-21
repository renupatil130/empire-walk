import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import type { Challenge, Post, Wallet } from '../../src/api/types';
import { ChallengeRow } from '../../src/components/ChallengeRow';
import { Glow, Coin, Crest, Medallion } from '../../src/components/heraldry';
import { Hud } from '../../src/components/Hud';
import { PostCard } from '../../src/components/PostCard';
import { area, compact, km } from '../../src/format';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, glow, space } from '../../src/theme';
import { useTracker } from '../../src/tracker';
import { Backdrop, Button, Card, Progress, Row, Section, Stat, T } from '../../src/ui';

function until(iso: string) {
  const s = Math.max(0, (new Date(iso).getTime() - Date.now()) / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

function QuickAction({ icon, label, color, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      <LinearGradient colors={[color + '55', '#0B0910']} style={[{ width: 54, height: 54, borderRadius: 4, borderWidth: 1, borderColor: color, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] }, glow(color, 0.3)]}>
        <Ionicons name={icon} size={22} color={colors.goldLight} style={{ transform: [{ rotate: '-45deg' }] }} />
      </LinearGradient>
      <Text style={{ fontFamily: fonts.heading, fontSize: 10, color: colors.textDim, letterSpacing: 1, marginTop: 4 }}>{label.toUpperCase()}</Text>
    </Pressable>
  );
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
  const bannerColor = me.crest?.primary ?? me.color;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Backdrop />
      <Hud />
      <ScrollView
        contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: 130 }}
        refreshControl={<RefreshControl tintColor={colors.gold} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {/* ── The empire banner ── */}
        <Card accent={bannerColor} padding={0}>
          <LinearGradient colors={[bannerColor + '66', bannerColor + '10', 'transparent']} style={{ padding: space(4), gap: 14, borderRadius: 4 }}>
            <Row gap={16}>
              <Glow size={84} strength={0.45}><Crest crest={me.crest} fallbackColor={me.color} size={84} /></Glow>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontFamily: fonts.heading, color: colors.gold, fontSize: 10.5, letterSpacing: 2 }}>
                  {me.levelBadge} {me.levelTitle.toUpperCase()}
                </Text>
                <Text numberOfLines={2} style={{ fontFamily: fonts.display, color: colors.text, fontSize: 22, lineHeight: 26, textShadowColor: '#000', textShadowRadius: 10 }}>
                  {me.empireName}
                </Text>
                <T dim size={13}>{me.title ? `${me.title} · ` : ''}@{me.username}{me.region ? ` · ${me.region.district}, ${me.region.state}` : ''}</T>
              </View>
              <Medallion level={me.level} progress={p?.overall ?? 1} size={54} />
            </Row>
            <Row gap={8}>
              <Stat label="Land" value={compact(me.stats.cellsOwned)} icon="grid" color={bannerColor} />
              <Stat label="Realm" value={area(me.stats.areaM2)} icon="expand" color={colors.royal} />
              <Stat label="Tribute" value={compact(me.stats.contributionPoints)} icon="people" color={colors.gold} />
            </Row>
            {p ? (
              <View style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T dim size={13}>Ascend to {p.next.badge} {p.next.title}</T>
                  <Text style={{ fontFamily: fonts.number, color: colors.goldLight }}>{Math.round(p.overall * 100)}%</Text>
                </Row>
                {[['Glory', p.xp, `${compact(me.stats.xp)} / ${compact(p.next.requires.xp)} XP`], ['Land', p.cells, `${me.stats.cellsOwned} / ${p.next.requires.cells}`],
                  ['Marches', p.distance, `${km(me.stats.totalDistanceM, 0)} / ${p.next.requires.distanceKm} km`]].map(([label, v, txt]) => (
                  <Row key={label as string} gap={8}>
                    <Text style={{ width: 62, fontFamily: fonts.heading, fontSize: 10, color: colors.textMute, letterSpacing: 1 }}>{(label as string).toUpperCase()}</Text>
                    <View style={{ flex: 1 }}><Progress value={v as number} color={(v as number) >= 1 ? colors.jade : colors.gold} height={7} /></View>
                    <Text style={{ width: 96, textAlign: 'right', fontFamily: fonts.bodyMedium, fontSize: 12, color: colors.textDim }}>{txt as string}</Text>
                  </Row>
                ))}
              </View>
            ) : <T color={colors.gold}>🐉 The highest dynasty rank is yours.</T>}
          </LinearGradient>
        </Card>

        <Button
          title={tracker.status === 'tracking' ? `Marching · ${km(tracker.distanceM)} · +${tracker.newCellsPreview} land` : 'March out & conquer'}
          icon={tracker.status === 'tracking' ? 'flag' : 'walk'} size="lg"
          color={tracker.status === 'tracking' ? colors.crimson : colors.gold}
          onPress={() => router.push('/(tabs)/map')}
        />

        {/* ── Treasury ── */}
        <Card title="Royal Treasury" onPress={() => router.push('/treasury')}>
          <Row style={{ justifyContent: 'space-around' }}>
            {(['gold', 'silver', 'bronze'] as const).map((k) => (
              <View key={k} style={{ alignItems: 'center', gap: 4 }}>
                <Coin kind={k} size={40} />
                <Text style={{ fontFamily: fonts.number, fontSize: 22, color: k === 'gold' ? colors.goldLight : k === 'silver' ? colors.silver : colors.bronze }}>{compact(me.stats[k])}</Text>
                <Text style={{ fontFamily: fonts.heading, fontSize: 9.5, color: colors.textMute, letterSpacing: 1.2 }}>{k.toUpperCase()}</Text>
              </View>
            ))}
          </Row>
          {wallet && (
            <Row style={{ justifyContent: 'space-between', borderTopWidth: 1, borderColor: colors.goldDark, paddingTop: 10 }}>
              <T size={13} color={wallet.schedule.goldLive ? colors.goldLight : colors.textDim}>
                {wallet.schedule.goldLive ? `👑 Gold rush! Ends in ${until(wallet.schedule.goldEndsAt!)}` : `Gold rush in ${until(wallet.schedule.nextGoldAt)}`}
              </T>
              <T size={13} dim>Worth ₹{(wallet.cashValuePaise / 100).toFixed(0)}</T>
            </Row>
          )}
        </Card>

        <Row gap={4} style={{ paddingVertical: 4 }}>
          <QuickAction icon="flash" label="Wars" color={colors.crimson} onPress={() => router.push('/battles')} />
          <QuickAction icon="ribbon" label="Honours" color={colors.royal} onPress={() => router.push('/achievements')} />
          <QuickAction icon="storefront" label="Bazaar" color={colors.bronze} onPress={() => router.push('/treasury?tab=offers')} />
          <QuickAction icon="person" label="Ruler" color={colors.sapphire} onPress={() => router.push('/(tabs)/profile')} />
        </Row>

        <Card title="Royal Decrees">
          {challenges.filter((c) => c.period === 'daily').slice(0, 3).map((c) => <ChallengeRow key={c.id} c={c} />)}
          <Pressable onPress={() => router.push('/challenges')}><T color={colors.gold} size={13} style={{ textAlign: 'right' }}>All decrees ›</T></Pressable>
        </Card>

        <Section title="Chronicle of the Realm" />
        {feed.length === 0 ? <T dim>Follow other rulers to read of their conquests here.</T> : feed.map((x) => <PostCard key={x.id} post={x} />)}
      </ScrollView>
    </SafeAreaView>
  );
}
