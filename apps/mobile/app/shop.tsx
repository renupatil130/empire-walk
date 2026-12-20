import React, { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '../src/api/client';
import { compact } from '../src/format';
import { useAuth } from '../src/state/auth';
import { colors, mapThemes } from '../src/theme';
import { Button, Card, H2, Row, Screen, T } from '../src/ui';

const KIND_LABEL: Record<string, string> = { map_theme: 'Map themes', profile_frame: 'Profile frames', title: 'Titles' };

export default function Shop() {
  const { me, refreshMe } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const load = useCallback(() => { api('/shop').then(setItems).catch(() => {}); }, []);
  useEffect(load, [load]);
  if (!me) return null;

  const kinds = [...new Set(items.map((i) => i.kind))];
  return (
    <Screen>
      <Card accent={colors.gold}>
        <T>Empire coins: <T bold color={colors.gold}>◈ {compact(me.stats.coins)}</T></T>
        <T dim size={12}>Earn coins by walking, claiming land, completing challenges and keeping your territory active.</T>
      </Card>
      {kinds.map((k) => (
        <View key={k} style={{ gap: 10 }}>
          <H2>{KIND_LABEL[k] ?? k}</H2>
          {items.filter((i) => i.kind === k).map((i) => {
            const equipped = k === 'map_theme' && me.mapTheme === i.key;
            const swatch = (mapThemes[i.key]?.[0] as any)?.stylers?.[0]?.color;
            return (
              <Card key={i.key}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={10} style={{ flex: 1 }}>
                    {swatch ? <View style={{ width: 28, height: 28, borderRadius: 6, backgroundColor: swatch, borderWidth: 1, borderColor: colors.border }} /> : null}
                    <View style={{ flex: 1 }}>
                      <T bold>{i.name}</T>
                      <T dim size={12}>{i.description}{i.min_level > 1 ? ` · Level ${i.min_level}+` : ''}</T>
                    </View>
                  </Row>
                  {i.owned || i.price_coins === 0 ? (
                    k === 'map_theme' ? (
                      <Button title={equipped ? 'Equipped' : 'Use'} variant={equipped ? 'ghost' : 'outline'} style={{ paddingVertical: 8 }}
                        onPress={async () => { await api('/me', { method: 'PATCH', body: { mapTheme: i.key } }); refreshMe(); }} />
                    ) : <T color={colors.lime}>Owned</T>
                  ) : (
                    <Button title={`◈ ${i.price_coins}`} color={colors.gold} style={{ paddingVertical: 8 }} onPress={async () => {
                      try {
                        await api(`/shop/${i.key}/buy`, { body: {} });
                        await refreshMe();
                        load();
                      } catch (e: any) { Alert.alert('Shop', e?.message); }
                    }} />
                  )}
                </Row>
              </Card>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}
