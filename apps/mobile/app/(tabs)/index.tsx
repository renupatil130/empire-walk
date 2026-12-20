import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../src/api/client';
import type { Challenge, Post } from '../../src/api/types';
import { ChallengeRow } from '../../src/components/ChallengeRow';
import { PostCard } from '../../src/components/PostCard';
import { area, compact, km } from '../../src/format';
import { onRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, space } from '../../src/theme';
import { useTracker } from '../../src/tracker';
import { Avatar, Button, Card, H1, H2, Progress, Row, Stat, T } from '../../src/ui';

export default function Home() {
  const { me, refreshMe } = useAuth();
  const tracker = useTracker();
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [feed, setFeed] = useState<Post[]>([]);
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [c, f, n] = await Promise.all([
      api<Challenge[]>('/challenges').catch(() => []),
      api<Post[]>('/feed?limit=20').catch(() => []),
      api<{ unread: number }>('/notifications?limit=1').catch(() => ({ unread: 0 })),
      refreshMe(),
    ]);
    setChallenges(c);
    setFeed(f);
    setUnread(n.unread);
  }, [refreshMe]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => onRealtime('notification', () => setUnread((u) => u + 1)), []);

  if (!me) return null;
  const p = me.progress;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <LinearGradient colors={['#160A30', colors.bg]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 360 }} />
      <ScrollView
        contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: 120 }}
        refreshControl={<RefreshControl tintColor={colors.cyan} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={12}>
            <Avatar uri={me.avatarUrl} name={me.username} color={me.color} size={48} />
            <View>
              <T mute size={12}>{me.levelBadge} {me.levelTitle.toUpperCase()}</T>
              <H1 style={{ fontSize: 19 }}>{me.empireName}</H1>
            </View>
          </Row>
          <Row gap={14}>
            <Pressable onPress={() => router.push('/shop')}><Row gap={4}><T bold color={colors.gold}>◈ {compact(me.stats.coins)}</T></Row></Pressable>
            <Pressable onPress={() => router.push('/notifications')} hitSlop={10}>
              <Ionicons name="notifications" size={24} color={colors.text} />
              {unread > 0 && <View style={{ position: 'absolute', right: -4, top: -4, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.magenta, alignItems: 'center', justifyContent: 'center' }}>
                <T size={10} bold>{unread > 9 ? '9+' : unread}</T>
              </View>}
            </Pressable>
          </Row>
        </Row>

        <Card accent={me.color}>
          <H2 style={{ color: me.color }}>Your Empire</H2>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Stat label="Territories" value={compact(me.stats.cellsOwned)} icon="grid" color={me.color} />
            <Stat label="Area" value={area(me.stats.areaM2)} icon="expand" color={colors.purple} />
            <Stat label="Tribute" value={compact(me.stats.contributionPoints)} icon="people" color={colors.gold} />
          </Row>
          {p ? (
            <View style={{ gap: 6, marginTop: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T dim size={13}>Next: {p.next.badge} {p.next.title}</T>
                <T dim size={13}>{Math.round(p.overall * 100)}%</T>
              </Row>
              <Progress value={p.overall} color={p.next.color} />
              <T mute size={11}>
                XP {compact(me.stats.xp)}/{compact(p.next.requires.xp)} · Cells {me.stats.cellsOwned}/{p.next.requires.cells} · {km(me.stats.totalDistanceM, 0)}/{p.next.requires.distanceKm} km
              </T>
            </View>
          ) : <T color={colors.gold}>🐉 Maximum level reached. Legendary.</T>}
        </Card>

        <Button
          title={tracker.status === 'tracking' ? `Tracking · ${km(tracker.distanceM)}` : 'Start conquering'}
          icon={tracker.status === 'tracking' ? 'radio' : 'walk'}
          color={tracker.status === 'tracking' ? colors.magenta : colors.cyan}
          onPress={() => router.push('/(tabs)/map')}
        />

        <Row gap={8}>
          <Stat label="Streak" value={`${me.stats.streakDays}d`} icon="flame" color={colors.orange} />
          <Stat label="Distance" value={km(me.stats.totalDistanceM, 1)} icon="footsteps" />
          <Stat label="XP" value={compact(me.stats.xp)} icon="flash" color={colors.lime} />
        </Row>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <H2>Challenges</H2>
            <Pressable onPress={() => router.push('/challenges')}><T color={colors.cyan} size={13}>All ›</T></Pressable>
          </Row>
          {challenges.filter((c) => c.period === 'daily').slice(0, 3).map((c) => <ChallengeRow key={c.id} c={c} />)}
        </Card>

        <Row gap={8}>
          <Button title="Battles" icon="flash" variant="outline" color={colors.magenta} style={{ flex: 1 }} onPress={() => router.push('/battles')} />
          <Button title="Badges" icon="medal" variant="outline" color={colors.gold} style={{ flex: 1 }} onPress={() => router.push('/achievements')} />
        </Row>

        <H2>Empire Chronicle</H2>
        {feed.length === 0 ? <T mute>Follow other rulers to see their conquests here.</T> : feed.map((p) => <PostCard key={p.id} post={p} />)}
      </ScrollView>
    </SafeAreaView>
  );
}
