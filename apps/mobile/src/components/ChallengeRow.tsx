import React from 'react';
import { View } from 'react-native';
import type { Challenge } from '../api/types';
import { compact, km } from '../format';
import { colors } from '../theme';
import { Progress, Row, T } from '../ui';

const fmt = (metric: string, v: number) => (metric.endsWith('distance_m') ? km(v, 1) : compact(v));

export function ChallengeRow({ c }: { c: Challenge }) {
  const done = !!c.completedAt;
  const color = done ? colors.lime : c.period === 'daily' ? colors.cyan : c.period === 'weekly' ? colors.purple : colors.gold;
  return (
    <View style={{ gap: 6, opacity: c.available ? 1 : 0.5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold>{done ? '✓ ' : ''}{c.title}</T>
        <T size={12} color={colors.gold}>+{c.rewardXp} XP · {c.rewardCoins}◈</T>
      </Row>
      <T dim size={13}>{c.available ? c.description : `${c.description} (join a group to take part)`}</T>
      <Progress value={c.progress / c.target} color={color} />
      <T mute size={11}>{fmt(c.metric, Math.min(c.progress, c.target))} / {fmt(c.metric, c.target)} · {c.period}</T>
    </View>
  );
}
