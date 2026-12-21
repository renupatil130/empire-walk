import type { Crest as CrestSpec } from '@empire/shared';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { api } from '../src/api/client';
import { Glow, Crest, DIVISION_KEYS, EMBLEM_KEYS, SHIELD_KEYS } from '../src/components/heraldry';
import { useAuth } from '../src/state/auth';
import { colors, glow, TINCTURES } from '../src/theme';
import { Button, Card, H1, Input, Row, Screen, Section, T } from '../src/ui';

/** Crest forge for a ruler (default) or an alliance (?groupId=…). */
export default function Forge() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const { me, refreshMe } = useAuth();
  const [c, setC] = useState<CrestSpec>({ shield: 'heater', division: 'per-pale', emblem: 'lion', primary: TINCTURES[0], secondary: TINCTURES[11], metal: 'gold', ...(groupId ? {} : me?.crest) });
  const [empireName, setEmpireName] = useState(me?.empireName ?? '');
  const [title, setTitle] = useState(me?.title ?? '');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<CrestSpec>) => setC({ ...c, ...p });

  const Swatches = ({ k }: { k: 'primary' | 'secondary' }) => (
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      {TINCTURES.map((t) => (
        <Pressable key={t} onPress={() => set({ [k]: t })} style={{ width: 34, height: 34, borderRadius: 3, backgroundColor: t, borderWidth: 2, borderColor: c[k] === t ? colors.goldLight : colors.goldDark }} />
      ))}
    </Row>
  );

  const Choices = <K extends string>({ keys, value, onPick, render }: { keys: K[]; value?: K; onPick: (k: K) => void; render: (k: K) => CrestSpec }) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {keys.map((k) => (
        <Pressable key={k} onPress={() => onPick(k)} style={{ padding: 6, borderRadius: 3, borderWidth: 1, borderColor: value === k ? colors.goldLight : colors.border, backgroundColor: value === k ? colors.selected : colors.inset }}>
          <Crest crest={render(k)} size={42} />
        </Pressable>
      ))}
    </ScrollView>
  );

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Glow size={140}><Crest crest={c} size={140} /></Glow>
        {!groupId && <H1 style={{ textAlign: 'center' }}>{empireName || 'Your Empire'}</H1>}
      </View>
      {!groupId && (
        <Card title="Your dynasty">
          <Input label="Empire name" value={empireName} onChangeText={setEmpireName} maxLength={40} />
          <Input label="Ruler's title (optional)" value={title} onChangeText={setTitle} maxLength={40} placeholder="e.g. Lord of the Deccan" />
        </Card>
      )}
      <Section title="Shield" />
      <Choices keys={SHIELD_KEYS} value={c.shield} onPick={(shield) => set({ shield })} render={(shield) => ({ ...c, shield })} />
      <Section title="Division" />
      <Choices keys={DIVISION_KEYS} value={c.division} onPick={(division) => set({ division })} render={(division) => ({ ...c, division })} />
      <Section title="Emblem" />
      <Choices keys={EMBLEM_KEYS} value={c.emblem} onPick={(emblem) => set({ emblem })} render={(emblem) => ({ ...c, emblem })} />
      <Section title="Field colour" />
      <Swatches k="primary" />
      <Section title="Second colour" />
      <Swatches k="secondary" />
      <Section title="Metal" />
      <Row gap={8}>
        {(['gold', 'silver'] as const).map((m) => (
          <Pressable key={m} onPress={() => set({ metal: m })} style={{ flex: 1, padding: 12, alignItems: 'center', borderWidth: 1, borderRadius: 3, borderColor: c.metal === m ? colors.goldLight : colors.border }}>
            <T bold color={m === 'gold' ? colors.goldLight : colors.silver}>{m.toUpperCase()}</T>
          </Pressable>
        ))}
      </Row>
      <Button title="Forge crest" icon="hammer" size="lg" loading={busy} onPress={async () => {
        setBusy(true);
        try {
          if (groupId) await api(`/groups/${groupId}`, { method: 'PATCH', body: { crest: c, color: c.primary } });
          else await api('/me', { method: 'PATCH', body: { crest: c, empireName, title: title || null } });
          await refreshMe();
          router.back();
        } catch (e: any) {
          Alert.alert('Forge', e?.message ?? 'Could not save');
        } finally {
          setBusy(false);
        }
      }} />
      <T mute size={12} style={{ textAlign: 'center' }}>Your crest flies over your capital on the War Map and beside your name everywhere.</T>
    </Screen>
  );
}
