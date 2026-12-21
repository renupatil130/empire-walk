import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import Mapbox from '@rnmapbox/maps';
import { Alert, Text, View } from 'react-native';
import { api } from '../../src/api/client';
import type { Session } from '../../src/api/types';
import { compact, duration, km, pace } from '../../src/format';
import { colors, fonts } from '../../src/theme';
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

  const coords = s.route?.coordinates ?? [];
  const lngs = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  const bounds = coords.length ? { ne: [Math.max(...lngs), Math.max(...lats)], sw: [Math.min(...lngs), Math.min(...lats)], paddingTop: 30, paddingBottom: 30, paddingLeft: 30, paddingRight: 30 } : undefined;
  const verified = s.status === 'verified';

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 40, color: verified ? colors.lime : s.status === 'flagged' ? colors.gold : colors.danger }}>
          {verified ? `+${s.newCells}` : s.status === 'flagged' ? 'IN REVIEW' : 'NOT COUNTED'}
        </Text>
        <T dim>{verified ? 'territories conquered' : s.status === 'flagged' ? 'Fitness saved · territory pending review' : 'This activity could not be verified'}</T>
      </View>

      {bounds && s.route && (
        <View style={{ height: 230, borderRadius: 4, overflow: 'hidden', borderWidth: 1, borderColor: colors.goldDeep }}>
          <Mapbox.MapView style={{ flex: 1 }} styleURL="mapbox://styles/mapbox/satellite-streets-v12" scrollEnabled={false} zoomEnabled={false} pitchEnabled={false}
            rotateEnabled={false} scaleBarEnabled={false} logoPosition={{ bottom: 6, left: 6 }} attributionPosition={{ bottom: 6, right: 6 }}>
            <Mapbox.Camera bounds={bounds} pitch={40} animationDuration={0} />
            <Mapbox.ShapeSource id="route" shape={{ type: 'Feature', properties: {}, geometry: s.route }}>
              <Mapbox.LineLayer id="route-glow" style={{ lineColor: colors.crimson, lineWidth: 10, lineBlur: 6, lineOpacity: 0.6 }} />
              <Mapbox.LineLayer id="route-line" style={{ lineColor: colors.goldLight, lineWidth: 3, lineCap: 'round', lineJoin: 'round' }} />
            </Mapbox.ShapeSource>
          </Mapbox.MapView>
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
          <H2>Report from the field</H2>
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
