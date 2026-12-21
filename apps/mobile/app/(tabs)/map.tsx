import { Ionicons } from '@expo/vector-icons';
import Mapbox, { MapState } from '@rnmapbox/maps';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { cellToBoundary } from 'h3-js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { haversine } from '@empire/shared';
import { api } from '../../src/api/client';
import type { Cell, CoinDrop, Cluster } from '../../src/api/types';
import { ExpansionBurst } from '../../src/components/ExpansionBurst';
import { Glow, Coin, Crest } from '../../src/components/heraldry';
import { Hud } from '../../src/components/Hud';
import { compact, duration, km } from '../../src/format';
import { onRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, mapThemes, scheme, typo } from '../../src/theme';
import { discardSession, finishSession, flushNow, setKnownCells, startSession, useTracker } from '../../src/tracker';
import { Avatar, Button, Card, H1, Pill, Row, T } from '../../src/ui';

type Layer = 'empires' | 'alliances' | 'mine';
interface Landmark { id: string; name: string; lat: number; lng: number; bonus_xp: number; visited: boolean }

const PUNE: [number, number] = [73.8567, 18.5204];
const HEIGHT = { mine: 22, group: 16, other: 10, fading: 3 } as const;

/** A coin that bobs above its spot. */
function CoinMarker({ drop, near }: { drop: CoinDrop; near: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(t, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [t]);
  const y = t.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  const tint = drop.kind === 'gold' ? colors.coinGold : colors.coinSilver;
  return (
    <View style={{ alignItems: 'center', opacity: drop.collected ? 0.35 : 1 }}>
      <Animated.View style={{ transform: [{ translateY: y }] }}>
        <Glow size={near ? 40 : 30} color={tint} strength={near ? 0.9 : 0.5}><Coin kind={drop.kind} size={near ? 40 : 30} /></Glow>
      </Animated.View>
      <View style={{ width: 18, height: 5, borderRadius: 9, backgroundColor: '#0008', marginTop: 2 }} />
      <Text style={{ fontFamily: fonts.number, fontSize: 11, color: '#FFFFFF', textShadowColor: '#000', textShadowRadius: 4 }}>
        {drop.collected ? '✓' : `×${drop.amount}`}
      </Text>
    </View>
  );
}

export default function WarMap() {
  const { me, refreshMe } = useAuth();
  const tracker = useTracker();
  const camera = useRef<Mapbox.Camera>(null);
  const [center, setCenter] = useState<[number, number] | null>(null);
  const [bounds, setBounds] = useState<{ ne: number[]; sw: number[] } | null>(null);
  const [cells, setCells] = useState<Cell[]>([]);
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [drops, setDrops] = useState<CoinDrop[]>([]);
  const [layer, setLayer] = useState<Layer>('empires');
  const [selected, setSelected] = useState<any | null>(null);
  const [sheet, setSheet] = useState<'treasure' | 'nearby' | null>(null);
  const [now, setNow] = useState(Date.now());
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') return setCenter(PUNE);
      const pos = await Location.getLastKnownPositionAsync() ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCenter([pos.coords.longitude, pos.coords.latitude]);
      api('/me/presence', { body: { lat: pos.coords.latitude, lng: pos.coords.longitude } }).catch(() => {});
    })().catch(() => setCenter(PUNE));
  }, []);

  useEffect(() => {
    if (tracker.status !== 'tracking') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [tracker.status]);

  const load = useCallback(async (b: { ne: number[]; sw: number[] }) => {
    const bbox = [b.sw[0], b.sw[1], b.ne[0], b.ne[1]].map((n) => n.toFixed(5)).join(',');
    const t = await api<{ mode: 'cells'; cells: Cell[] } | { mode: 'clusters'; clusters: Cluster[] }>(`/territory?bbox=${bbox}&groups=${layer === 'alliances'}`).catch(() => null);
    if (t?.mode === 'cells') {
      setCells(t.cells);
      setClusters([]);
      setKnownCells(t.cells.map((c) => c.h3));
    } else if (t) {
      setClusters(t.clusters);
      setCells([]);
    }
    api<Landmark[]>(`/landmarks?bbox=${bbox}`).then(setLandmarks).catch(() => {});
    const mid = [(b.ne[1] + b.sw[1]) / 2, (b.ne[0] + b.sw[0]) / 2];
    api<{ drops: CoinDrop[] }>(`/coins/nearby?lat=${mid[0]}&lng=${mid[1]}&radius=4000`).then((r) => setDrops(r.drops)).catch(() => {});
  }, [layer]);

  const onIdle = (s: MapState) => {
    const b = s.properties.bounds;
    setBounds(b);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => load(b), 250);
  };
  useEffect(() => { if (bounds) load(bounds); }, [layer]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onRealtime('territory:claimed', () => { if (bounds) load(bounds); }), [bounds, load]);

  // ── GeoJSON for the map layers ──
  const territory = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: cells
      .filter((c) => layer !== 'mine' || c.relation !== 'other')
      .map((c) => ({
        type: 'Feature', id: c.h3,
        properties: {
          h3: c.h3, color: c.color, relation: c.relation, fading: c.state === 'fading',
          height: c.state === 'fading' ? HEIGHT.fading : HEIGHT[c.relation],
        },
        geometry: { type: 'Polygon', coordinates: [c.polygon] },
      })),
  }), [cells, layer]);

  const clusterShape = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: clusters.map((c, i) => ({ type: 'Feature', id: i, properties: { color: c.color, total: c.total, label: compact(c.total) }, geometry: { type: 'Point', coordinates: [c.lng, c.lat] } })),
  }), [clusters]);

  const live = useMemo<GeoJSON.FeatureCollection>(() => ({
    type: 'FeatureCollection',
    features: tracker.liveCells.slice(-500).map((h) => ({
      type: 'Feature', properties: {},
      geometry: { type: 'Polygon', coordinates: [cellToBoundary(h, true) as number[][]] },
    })),
  }), [tracker.liveCells]);

  const path = useMemo<GeoJSON.Feature | null>(() => tracker.path.length > 1 ? {
    type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: tracker.path.map((p) => [p.longitude, p.latitude]) },
  } : null, [tracker.path]);

  /** The capital: the heart of the player's own territory on screen. */
  const capital = useMemo(() => {
    const mine = cells.filter((c) => c.relation === 'mine');
    if (mine.length < 3) return null;
    const pts = mine.map((c) => c.polygon[0]);
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] as [number, number];
  }, [cells]);

  const here = tracker.current ? { lat: tracker.current.latitude, lng: tracker.current.longitude } : center ? { lat: center[1], lng: center[0] } : null;
  const dropsWithDistance = drops.map((d) => ({ ...d, distanceM: here ? Math.round(haversine(here, d)) : d.distanceM }));
  const collectable = dropsWithDistance.filter((d) => !d.collected && d.remaining > 0 && tracker.status === 'tracking' && d.distanceM <= d.radiusM + 10);
  const liveCount = dropsWithDistance.filter((d) => !d.collected && d.remaining > 0).length;

  const collect = async (d: CoinDrop) => {
    try {
      await flushNow();
      const r = await api<{ kind: string; amount: number; spot: string }>('/coins/claim', { body: { dropId: d.dropId, sessionId: tracker.sessionId } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDrops((ds) => ds.map((x) => (x.dropId === d.dropId ? { ...x, collected: true } : x)));
      Alert.alert(`${r.amount} ${r.kind} coins collected`, `From ${r.spot}. They join your treasury when this march is verified.`);
    } catch (e: any) {
      Alert.alert('Not yet', e?.message ?? 'Try again in a moment');
    }
  };

  const start = async () => {
    try {
      await startSession('manual');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    } catch (e: any) {
      Alert.alert('Could not march out', e?.message ?? 'Try again');
    }
  };

  const finish = () => {
    Alert.alert('End this march?', 'Your route will be verified and your empire updated.', [
      { text: 'Keep marching', style: 'cancel' },
      { text: 'Abandon', style: 'destructive', onPress: () => discardSession() },
      {
        text: 'Return home', onPress: async () => {
          try {
            const r = await finishSession();
            await refreshMe();
            if (bounds) load(bounds);
            if (r) router.push(`/session/${r.id}`);
          } catch (e: any) {
            Alert.alert('Not finished yet', e?.message ?? 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  const onTerritoryPress = async (e: any) => {
    const h3 = e?.features?.[0]?.properties?.h3;
    if (!h3) return;
    setSelected({ loading: true });
    setSelected(await api(`/territory/cell/${h3}`).catch(() => null));
  };

  const theme = mapThemes[me?.mapTheme ?? 'neon_night'] ?? mapThemes.neon_night;
  const elapsed = tracker.startedAt ? (now - tracker.startedAt) / 1000 : 0;
  const myColor = me?.crest?.primary ?? me?.color ?? colors.crimson;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {center && (
        <Mapbox.MapView
          style={{ flex: 1 }}
          styleURL={theme.style}
          projection="globe"
          scaleBarEnabled={false}
          compassEnabled
          compassViewPosition={1}
          compassViewMargins={{ x: 14, y: 150 }}
          logoPosition={{ bottom: 104, left: 8 }}
          attributionPosition={{ bottom: 104, right: 8 }}
          onMapIdle={onIdle}
          onPress={() => setSelected(null)}
        >
          <Mapbox.Camera
            ref={camera}
            defaultSettings={{ centerCoordinate: center, zoomLevel: 15.6, pitch: 58, heading: -18 }}
            followUserLocation={tracker.status === 'tracking'}
            followZoomLevel={16.8}
            followPitch={62}
            animationMode="flyTo"
          />
          <Mapbox.RasterDemSource id="dem" url="mapbox://mapbox.mapbox-terrain-dem-v1" tileSize={512} maxZoomLevel={14}>
            <Mapbox.Terrain style={{ exaggeration: 1.3 }} />
          </Mapbox.RasterDemSource>
          <Mapbox.Atmosphere style={{ color: colors.atmo, highColor: colors.atmoHigh, horizonBlend: 0.08, spaceColor: colors.space, starIntensity: scheme === 'light' ? 0 : 0.4 }} />
          {/* Greyscale satellite so the coloured empires stand out (darker in dark mode). */}
          <Mapbox.RasterLayer id="satellite" existing style={{ rasterBrightnessMax: colors.mapBrightness, rasterSaturation: -1, rasterContrast: 0.15 }} />

          <Mapbox.ShapeSource id="territory" shape={territory} onPress={onTerritoryPress} hitbox={{ width: 8, height: 8 }}>
            <Mapbox.FillLayer id="territory-flat" maxZoomLevel={13.5} style={{ fillColor: ['get', 'color'], fillOpacity: 0.45 }} />
            <Mapbox.FillExtrusionLayer id="territory-walls" minZoomLevel={13.5} maxZoomLevel={24} style={{
              fillExtrusionColor: ['get', 'color'],
              fillExtrusionHeight: ['interpolate', ['linear'], ['zoom'], 13.5, 0, 15, ['get', 'height']],
              fillExtrusionBase: 0,
              fillExtrusionOpacity: 0.62,
              fillExtrusionVerticalGradient: true,
            }} />
            <Mapbox.LineLayer id="territory-glow" style={{
              lineColor: ['get', 'color'], lineWidth: ['case', ['==', ['get', 'relation'], 'mine'], 6, 3], lineBlur: 4,
              lineOpacity: ['case', ['get', 'fading'], 0.15, 0.55],
            }} />
            <Mapbox.LineLayer id="territory-edge" style={{
              lineColor: ['case', ['==', ['get', 'relation'], 'mine'], colors.gold, ['get', 'color']],
              lineWidth: ['case', ['==', ['get', 'relation'], 'mine'], 1.6, 1], lineOpacity: ['case', ['get', 'fading'], 0.35, 0.95],
            }} />
          </Mapbox.ShapeSource>

          <Mapbox.ShapeSource id="clusters" shape={clusterShape}>
            <Mapbox.CircleLayer id="cluster-dots" style={{
              circleColor: ['get', 'color'], circleOpacity: 0.85, circleStrokeColor: colors.gold, circleStrokeWidth: 1.5,
              circleRadius: ['interpolate', ['linear'], ['get', 'total'], 1, 10, 200, 22, 2000, 34],
            }} />
            <Mapbox.SymbolLayer id="cluster-labels" style={{ textField: ['get', 'label'], textSize: 11, textColor: '#FFF', textHaloColor: '#000', textHaloWidth: 1 }} />
          </Mapbox.ShapeSource>

          <Mapbox.ShapeSource id="live" shape={live}>
            <Mapbox.FillLayer id="live-fill" style={{ fillColor: myColor, fillOpacity: 0.35 }} />
            <Mapbox.LineLayer id="live-edge" style={{ lineColor: colors.gold, lineWidth: 1.8, lineDasharray: [2, 2] }} />
          </Mapbox.ShapeSource>

          {path && (
            <Mapbox.ShapeSource id="march" shape={path}>
              <Mapbox.LineLayer id="march-glow" style={{ lineColor: '#000000', lineWidth: 12, lineBlur: 7, lineOpacity: 0.7 }} />
              <Mapbox.LineLayer id="march-line" style={{ lineColor: '#FFFFFF', lineWidth: 3, lineCap: 'round', lineJoin: 'round' }} />
            </Mapbox.ShapeSource>
          )}

          {capital && (
            <Mapbox.MarkerView coordinate={capital} allowOverlap>
              <View style={{ alignItems: 'center' }}>
                <Crest crest={me?.crest} fallbackColor={myColor} size={34} />
                <Text style={{ fontFamily: fonts.bodyBold, fontSize: 10.5, letterSpacing: 1, color: '#FFFFFF', textShadowColor: '#000', textShadowRadius: 4, marginTop: 2 }}>Capital</Text>
              </View>
            </Mapbox.MarkerView>
          )}

          {dropsWithDistance.map((d) => (
            <Mapbox.MarkerView key={d.dropId} coordinate={[d.lng, d.lat]} allowOverlap>
              <Pressable onPress={() => setSheet('treasure')}><CoinMarker drop={d} near={d.distanceM <= d.radiusM + 10} /></Pressable>
            </Mapbox.MarkerView>
          ))}

          {landmarks.map((l) => (
            <Mapbox.MarkerView key={l.id} coordinate={[l.lng, l.lat]}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: l.visited ? '#000000AA' : '#FFFFFF',
                borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="star" size={12} color={l.visited ? '#FFFFFF' : '#000000'} />
              </View>
            </Mapbox.MarkerView>
          ))}

          <Mapbox.LocationPuck puckBearingEnabled puckBearing="heading" pulsing={{ isEnabled: true, color: colors.gold, radius: 40 }} />
        </Mapbox.MapView>
      )}

      <ExpansionBurst color={colors.goldLight} />

      <SafeAreaView edges={['top']} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} pointerEvents="box-none">
        <Hud translucent />
        <View style={{ paddingHorizontal: 16, paddingTop: 6, gap: 10 }} pointerEvents="box-none">
          <Row gap={6} style={{ alignSelf: 'flex-start', padding: 4, borderRadius: 999, backgroundColor: colors.glass }}>
            <Pill label="Empires" active={layer === 'empires'} onPress={() => setLayer('empires')} />
            <Pill label="Alliances" active={layer === 'alliances'} onPress={() => setLayer('alliances')} />
            <Pill label="My land" active={layer === 'mine'} onPress={() => setLayer('mine')} />
          </Row>
          <View style={{ alignSelf: 'flex-end', gap: 8 }}>
            <MapButton icon="people" onPress={() => setSheet('nearby')} />
            <MapButton icon="locate" onPress={async () => {
              const pos = await Location.getCurrentPositionAsync({});
              camera.current?.setCamera({ centerCoordinate: [pos.coords.longitude, pos.coords.latitude], zoomLevel: 16, pitch: 58, animationDuration: 900 });
            }} />
          </View>
        </View>
      </SafeAreaView>

      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 104, gap: 10 }} pointerEvents="box-none">
        {liveCount > 0 && (
          <Pressable onPress={() => setSheet('treasure')} style={{ alignSelf: 'flex-start' }}>
            <BlurView intensity={50} tint={scheme === 'light' ? 'light' : 'dark'} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, paddingRight: 14, height: 38,
              borderWidth: 1, borderColor: collectable.length ? colors.text : colors.hairline, borderRadius: 999, overflow: 'hidden', backgroundColor: colors.glass }}>
              <Coin kind={dropsWithDistance.some((d) => d.kind === 'gold' && !d.collected) ? 'gold' : 'silver'} size={26} />
              <Text style={{ fontFamily: fonts.bodyMedium, color: colors.text, fontSize: 13.5, letterSpacing: -0.1 }}>
                {collectable.length ? `${collectable.length} treasure in reach` : `${liveCount} treasure nearby`}
              </Text>
            </BlurView>
          </Pressable>
        )}

        {selected && !selected.loading && (
          <Card padding={16} style={{ backgroundColor: colors.glass }}>
            <Row style={{ justifyContent: 'space-between' }}>
              {selected.claimed && selected.owner ? (
                <Pressable onPress={() => router.push(`/user/${selected.owner.id}`)} style={{ flex: 1 }}>
                  <Row gap={10}>
                    <Avatar uri={selected.owner.avatarUrl} name={selected.owner.username} color={selected.owner.color} size={38} />
                    <View style={{ flex: 1 }}>
                      <T bold>{selected.owner.empireName}</T>
                      <T dim size={12}>{selected.group ? `${selected.group.name} · ` : ''}{selected.visitCount} visitors · {compact(selected.contributionTotal)} tribute paid</T>
                    </View>
                  </Row>
                </Pressable>
              ) : <T bold>Unclaimed land — march here to claim it</T>}
              <Pressable onPress={() => setSelected(null)} hitSlop={10}><Ionicons name="close" size={20} color={colors.textDim} /></Pressable>
            </Row>
            {selected.claimed && selected.owner?.id !== me?.id && (
              <T mute size={12}>Marching through pays this ruler tribute and earns you exploration XP. The land stays theirs.</T>
            )}
          </Card>
        )}

        {tracker.status === 'tracking' || tracker.status === 'finishing' ? (
          <Card padding={18} style={{ backgroundColor: colors.glass }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <HudStat label="March" value={duration(elapsed)} />
              <HudStat label="Distance" value={km(tracker.distanceM)} />
              <HudStat label="Steps" value={compact(tracker.steps)} />
              <HudStat label="New land" value={`+${tracker.newCellsPreview}`} />
            </Row>
            {tracker.error ? <T color={colors.danger} size={12}>{tracker.error}</T> : null}
            {collectable.map((d) => (
              <Button key={d.dropId} title={`Collect ${d.amount} ${d.kind}`} color={d.kind === 'gold' ? colors.gold : colors.silverDeep} icon="sparkles" onPress={() => collect(d)} />
            ))}
            <Button title="Return home" icon="flag" variant="outline" loading={tracker.status === 'finishing'} onPress={finish} />
          </Card>
        ) : (
          <Button title="March out" size="lg" onPress={start} loading={tracker.status === 'starting'} />
        )}
      </View>

      <TreasureSheet open={sheet === 'treasure'} onClose={() => setSheet(null)} drops={dropsWithDistance} marching={tracker.status === 'tracking'} onCollect={collect} />
      <NearbySheet open={sheet === 'nearby'} onClose={() => setSheet(null)} here={here} myGroupId={me?.groupId ?? null} />
    </View>
  );
}

function MapButton({ icon, onPress }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={19} color={colors.text} />
    </Pressable>
  );
}

function HudStat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={[{ fontFamily: fonts.bodyMedium, color, fontSize: 22, letterSpacing: -0.6 }, typo.num]}>{value}</Text>
      <Text style={{ fontFamily: fonts.body, color: colors.textDim, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: colors.scrim }} onPress={onClose} />
      <View style={{ maxHeight: '72%', backgroundColor: colors.bgElevated, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 10, gap: 14 }}>
        <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.hairline }} />
        <Row style={{ justifyContent: 'space-between' }}><H1 size={26}>{title}</H1><Pressable onPress={onClose} hitSlop={10}><Ionicons name="close" size={22} color={colors.textDim} /></Pressable></Row>
        <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 30 }}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

function TreasureSheet({ open, onClose, drops, marching, onCollect }: {
  open: boolean; onClose: () => void; drops: CoinDrop[]; marching: boolean; onCollect: (d: CoinDrop) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Treasure nearby">
      <T dim size={13}>Gold appears every Sunday; silver every two days. Walk into the spot's circle during a march to collect. Coins are added once your march is verified.</T>
      {drops.length === 0 && <T mute>No treasure in this area right now.</T>}
      {drops.map((d) => {
        const inReach = marching && d.distanceM <= d.radiusM + 10 && !d.collected && d.remaining > 0;
        return (
          <Row key={d.dropId} gap={12} style={{ opacity: d.collected || d.remaining === 0 ? 0.5 : 1 }}>
            <Coin kind={d.kind} size={34} />
            <View style={{ flex: 1 }}>
              <T bold>{d.name}</T>
              <T dim size={12}>{d.amount} {d.kind} · {d.distanceM < 1000 ? `${d.distanceM} m` : km(d.distanceM, 1)} away · {d.collected ? 'collected' : `${d.remaining} left`}</T>
            </View>
            {inReach && <Button title="Collect" size="sm" onPress={() => onCollect(d)} />}
          </Row>
        );
      })}
    </Sheet>
  );
}

function NearbySheet({ open, onClose, here, myGroupId }: { open: boolean; onClose: () => void; here: { lat: number; lng: number } | null; myGroupId: string | null }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    if (open && here) api(`/nearby?lat=${here.lat}&lng=${here.lng}`).then(setData).catch(() => {});
  }, [open, here?.lat, here?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const invite = async (username: string) => {
    try {
      await api(`/groups/${myGroupId}/invites`, { body: { username } });
      Alert.alert('Envoy sent', `${username} has been invited to your alliance.`);
    } catch (e: any) {
      Alert.alert('Invite', e?.message);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Rulers & alliances nearby">
      <T mute size={12}>Players active within roughly {data?.approxRadiusKm ?? 4} km. Exact positions are never shared.</T>
      {(data?.players ?? []).length === 0 && <T dim>No rulers marching nearby right now.</T>}
      {(data?.players ?? []).map((p: any) => (
        <Row key={p.id} gap={10}>
          <Pressable onPress={() => { onClose(); router.push(`/user/${p.id}`); }} style={{ flex: 1 }}>
            <Row gap={10}><Avatar uri={p.avatarUrl} name={p.username} color={p.color} size={36} /><View style={{ flex: 1 }}><T bold>{p.empireName}</T><T dim size={12}>{p.levelTitle} · {compact(p.cellsOwned)} territories</T></View></Row>
          </Pressable>
          {myGroupId && !p.groupId && <Button title="Recruit" size="sm" variant="outline" onPress={() => invite(p.username)} />}
        </Row>
      ))}
      {(data?.groups ?? []).map((g: any) => (
        <Pressable key={g.id} onPress={() => { onClose(); router.push(`/group/${g.id}`); }}>
          <Row gap={10}><Avatar uri={g.logo_url} name={g.name} color={g.color} size={36} /><View style={{ flex: 1 }}><T bold>{g.name}</T><T dim size={12}>{g.members}/{g.max_members} members · {compact(g.cells_owned)} territories</T></View></Row>
        </Pressable>
      ))}
    </Sheet>
  );
}
