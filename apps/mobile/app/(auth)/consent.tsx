import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '../../src/api/client';
import { useAuth } from '../../src/state/auth';
import { colors } from '../../src/theme';
import { ensurePermissions } from '../../src/tracker';
import { Button, Card, H1, H2, Pill, Row, Screen, T } from '../../src/ui';

const POINTS: [keyof typeof Ionicons.glyphMap, string, string][] = [
  ['navigate', 'Location only while you play', 'We record GPS during walks and runs you start (or auto-detected ones if you turn that on).'],
  ['eye-off', 'Your live location stays private', 'Other players see your territory, never where you are right now. "Nearby" uses a ~4 km area.'],
  ['home', 'Home privacy zone', 'Set a home zone in Settings and nothing around it will ever be claimed or shown.'],
  ['shield-checkmark', 'Public spaces only', 'Only walk public streets, parks and paths. Restricted and private areas can never be claimed.'],
];

export default function Consent() {
  const { refreshMe, me } = useAuth();
  const router = useRouter();
  const [cities, setCities] = useState<{ id: string; name: string }[]>([]);
  const [city, setCity] = useState<string | null>(me?.cityId ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/cities', { auth: false }).then(setCities).catch(() => {});
  }, []);

  return (
    <Screen>
      <H1>Before you conquer</H1>
      {POINTS.map(([icon, title, body]) => (
        <Card key={title}>
          <Row gap={12}>
            <Ionicons name={icon} size={22} color={colors.cyan} />
            <View style={{ flex: 1, gap: 2 }}>
              <T bold>{title}</T>
              <T dim size={13}>{body}</T>
            </View>
          </Row>
        </Card>
      ))}
      <H2>Your home city</H2>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cities.map((c) => <Pill key={c.id} label={c.name} active={city === c.id} onPress={() => setCity(c.id)} />)}
      </View>
      <Button
        title="Allow location & start"
        icon="checkmark"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await ensurePermissions(false);
            await api('/me', { method: 'PATCH', body: { locationConsent: true, cityId: city } });
            await refreshMe();
            router.replace('/(tabs)');
          } catch (e: any) {
            Alert.alert('Location needed', e?.message ?? 'Please allow location to play.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
