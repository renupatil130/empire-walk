import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Platform, Text, View } from 'react-native';
import MapView, { Polyline, PROVIDER_DEFAULT, PROVIDER_GOOGLE } from 'react-native-maps';
import { api } from '../../src/api/client';
import type { Session } from '../../src/api/types';
import { compact, duration, km, pace } from '../../src/format';
import { colors, fonts, mapThemes } from '../../src/theme';
import { Button, Card, H2, Loading, Row, Screen, Stat, T } from '../../src/ui';

const FLAG_TEXT: Record<string, string> = {
  MOCK_LOCATION: 'A mock-location app was detected', TELEPORT: 'Your position jumped unrealistically',
  VEHICLE_SPEED: 'Part of the route was at vehicle speed', HIGH_AVERAGE_SPEED: 'Average speed too high for walking/running',
  STEP_MISMATCH: 'Step count did not match the distance', NO_STEPS: 'No steps were recorded',
  ROBOTIC_TIMING: 'GPS timing looked simulated', SYNTHETIC_PATH: 'Route looked simulated',
  TIME_ANOMALY: 'Timestamps were inconsistent', POOR_GPS: 'GPS signal was poor', ABANDONED: 'Session was left open too long',
};

export default function SessionSummary() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [s, setS] = useState<Session | null>(null);
  useEffect(() => { api<Session>(`/sessions/${id}`).then(setS).catch(() => {}); }, [id]);
  if (!s) return <Screen><Loading /></Screen>;

  const coords = s.route?.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng })) ?? [];
  const lats = coords.map((c) => c.latitude);
  const lngs = coords.map((c) => c.longitude);
  const region = coords.length ? {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2, longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.005, (Math.max(...lats) - Math.min(...lats)) * 1.5), longitudeDelta: Math.max(0.005, (Math.max(...lngs) - Math.min(...lngs)) * 1.5),
  } : undefined;
  const verified = s.status === 'verified';

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 40, color: verified ? colors.lime : s.status === 'flagged' ? colors.gold : colors.danger }}>
          {verified ? `+${s.newCells}` : s.status === 'flagged' ? 'IN REVIEW' : 'NOT COUNTED'}
        </Text>
        <T dim>{verified ? 'territories claimed' : s.status === 'flagged' ? 'Fitness saved · territory pending review' : 'This activity could not be verified'}</T>
      </View>

      {region && (
        <View style={{ height: 220, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
          <MapView style={{ flex: 1 }} initialRegion={region} provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
            customMapStyle={mapThemes.neon_night as any} userInterfaceStyle="dark" scrollEnabled={false} zoomEnabled={false}>
            <Polyline coordinates={coords} strokeColor={colors.magenta} strokeWidth={4} />
          </MapView>
        </View>
      )}

      <Row gap={8}>
        <Stat label="Distance" value={km(s.distanceM)} icon="footsteps" />
        <Stat label="Time" value={duration(s.movingTimeS)} icon="time" color={colors.purple} />
        <Stat label="Pace" value={pace(s.avgSpeedMps)} icon="speedometer" color={colors.magenta} />
      </Row>
      <Row gap={8}>
        <Stat label="Steps" value={compact(s.steps)} icon="walk" color={colors.lime} />
        <Stat label="Calories*" value={compact(s.calories)} icon="flame" color={colors.orange} />
        <Stat label="XP" value={`+${s.xpEarned}`} icon="flash" color={colors.gold} />
      </Row>

      {verified && (
        <Card>
          <H2>Empire report</H2>
          <T>🏴 {s.newCells} new territories claimed</T>
          <T>🛡️ {s.revisitedCells} of your territories reinforced</T>
          <T>🧭 {s.foreignCells} rival territories explored (their owners earned tribute)</T>
          <T>◈ {s.coinsEarned} empire coins</T>
        </Card>
      )}

      {s.flags.length > 0 && (
        <Card accent={colors.gold}>
          <H2>Why it was checked</H2>
          {s.flags.map((f) => <T key={f} dim>• {FLAG_TEXT[f] ?? f}</T>)}
          <Button title="Contact support" variant="outline" color={colors.gold} onPress={async () => {
            await api('/reports', { body: { kind: 'complaint', reason: 'bug', details: `Session ${s.id} was ${s.status}. Flags: ${s.flags.join(', ')}` } });
            Alert.alert('Sent', 'Our team will take a look.');
          }} />
        </Card>
      )}

      {verified && <Button title="Share to feed" icon="megaphone" onPress={async () => {
        await api('/posts', { body: { kind: 'session', sessionId: s.id, body: `Conquered ${s.newCells} territories on a ${km(s.distanceM, 1)} ${s.activityType}!` } });
        Alert.alert('Shared', 'Your followers can see it now.');
      }} />}
    </Screen>
  );
}
