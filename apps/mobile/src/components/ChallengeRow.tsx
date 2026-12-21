import React from 'react';
import { View } from 'react-native';
import type { Challenge } from '../api/types';
import { compact, km } from '../format';
import { typo } from '../theme';
import { Progress, Row, T } from '../ui';

const fmt = (metric: string, v: number) => (metric.endsWith('distance_m') ? km(v, 1) : compact(v));

export function ChallengeRow({ c }: { c: Challenge }) {
  const done = !!c.completedAt;
  return (
    <View style={{ gap: 8, paddingVertical: 4, opacity: c.available ? 1 : 0.5 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={15}>{done ? '✓  ' : ''}{c.title}</T>
          <T dim size={13}>{c.available ? c.description : `${c.description} (join a group to take part)`}</T>
        </View>
        <T size={12.5} dim style={typo.num}>+{c.rewardXp} XP</T>
      </Row>
      <Progress value={c.progress / c.target} />
      <T mute size={12} style={typo.num}>{fmt(c.metric, Math.min(c.progress, c.target))} of {fmt(c.metric, c.target)}</T>
    </View>
  );
}
