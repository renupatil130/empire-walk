import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '../src/api/client';
import { colors } from '../src/theme';
import { Card, Loading, Row, Screen, T } from '../src/ui';

export default function Achievements() {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => { api('/me/achievements').then(setItems).catch(() => setItems([])); }, []);
  if (!items) return <Screen><Loading /></Screen>;
  return (
    <Screen>
      {items.map((a) => (
        <Card key={a.key} accent={a.earnedAt ? colors.gold : undefined}>
          <Row gap={14} style={{ opacity: a.earnedAt ? 1 : 0.45 }}>
            <Text style={{ fontSize: 32 }}>{a.badge}</Text>
            <View style={{ flex: 1 }}>
              <T bold>{a.title}</T>
              <T dim size={13}>{a.description}</T>
              {a.earnedAt ? <T size={11} color={colors.gold}>Earned {new Date(a.earnedAt).toLocaleDateString()}</T> : null}
            </View>
            {a.xp ? <T size={12} color={colors.gold}>+{a.xp} XP</T> : null}
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
