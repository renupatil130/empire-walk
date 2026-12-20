import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { cellToBoundary } from 'h3-js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polygon, Polyline, PROVIDER_DEFAULT, PROVIDER_GOOGLE, Region } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../src/api/client';
import type { Cell, Cluster } from '../../src/api/types';
import { ExpansionBurst } from '../../src/components/ExpansionBurst';
import { compact, duration, km } from '../../src/format';
import { onRealtime } from '../../src/realtime';
import { useAuth } from '../../src/state/auth';
import { colors, fonts, glow, mapThemes, radius } from '../../src/theme';
import { discardSession, finishSession, setKnownCells, startSession, useTracker } from '../../src/tracker';
import { Avatar, Button, Card, H2, Pill, Row, T } from '../../src/ui';

type Layer = 'empires' | 'groups' | 'mine';
interface Landmark { id: string; name: string; lat: number; lng: number; bonus_xp: number; visited: boolean }

const PUNE: Region = { latitude: 18.5204, longitude: 73.8567, latitudeDelta: 0.03, longitudeDelta: 0.03 };

export default function EmpireMap() {
  const { me, refreshMe } = useAuth();
  const tracker = useTracker();
  const mapRef = useRef<MapView>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const [cells, setCells] = useState<Cell[]>([]);
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [landmarks, setLandmarks] = useState<Landmark[]>([]);
  const [layer, setLayer] = useState<Layer>('empires');
  const [selected, setSelected] = useState<any | null>(null);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const [citiesOpen, setCitiesOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Start on the user's position.
  useEffect(() => {
    (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted') return setRegion(PUNE);
      const pos = await Location.getLastKnownPositionAsync() ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const r = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.012, longitudeDelta: 0.012 };
      setRegion(r);
      api('/me/presence', { body: { lat: r.latitude, lng: r.longitude } }).catch(() => {});
    })().catch(() => setRegion(PUNE));
  }, []);

  useEffect(() => {
    if (tracker.status !== 'tracking') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [tracker.status]);

  // Follow the walker.
  useEffect(() => {
    if (tracker.status === 'tracking' && tracker.current) {
      mapRef.current?.animateCamera({ center: tracker.current }, { duration: 600 });
    }
  }, [tracker.current, tracker.status]);

  const load = useCallback(async (r: Region) => {
    const bbox = [r.longitude - r.longitudeDelta / 2, r.latitude - r.latitudeDelta / 2, r.longitude + r.longitudeDelta / 2, r.latitude + r.latitudeDelta / 2]
      .map((n) => n.toFixed(5)).join(',');
    const t = await api<{ mode: 'cells'; cells: Cell[] } | { mode: 'clusters'; clusters: Cluster[] }>(`/territory?bbox=${bbox}&groups=${layer === 'groups'}`).catch(() => null);
    if (!t) return;
    if (t.mode === 'cells') {
      setCells(t.cells);
      setClusters([]);
      setKnownCells(t.cells.map((c) => c.h3));
    } else {
      setClusters(t.clusters);
      setCells([]);
    }
    api<Landmark[]>(`/landmarks?bbox=${bbox}`).then(setLandmarks).catch(() => {});
  }, [layer]);

  const onRegion = (r: Region) => {
    setRegion(r);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => load(r), 350);
  };

  useEffect(() => { if (region) load(region); }, [layer]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live updates when anyone in the city claims land.
  useEffect(() => onRealtime('territory:claimed', () => { if (region) load(region); }), [region, load]);

  const visibleCells = useMemo(() => (layer === 'mine' ? cells.filter((c) => c.relation !== 'other') : cells), [cells, layer]);
  const livePolys = useMemo(
    () => tracker.liveCells.slice(-400).map((h) => ({ h, coords: cellToBoundary(h).map(([lat, lng]) => ({ latitude: lat, longitude: lng })) })),
    [tracker.liveCells],
  );

  const start = async () => {
    try {
      await startSession('manual');
    } catch (e: any) {
      Alert.alert('Could not start', e?.message ?? 'Try again');
    }
  };

  const finish = () => {
    Alert.alert('Finish this activity?', 'Your route will be verified and your empire updated.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => discardSession() },
      {
        text: 'Finish', onPress: async () => {
          try {
            const r = await finishSession();
            await refreshMe();
            if (region) load(region);
            if (r) router.push(`/session/${r.id}`);
          } catch (e: any) {
            Alert.alert('Not finished yet', e?.message ?? 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  const selectCell = async (c: Cell) => {
    setSelected({ loading: true, h3: c.h3, color: c.color });
    setSelected(await api(`/territory/cell/${c.h3}`).catch(() => null));
  };

  const theme = mapThemes[me?.mapTheme ?? 'neon_night'] ?? mapThemes.neon_night;
  const elapsed = tracker.startedAt ? (now - tracker.startedAt) / 1000 : 0;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {region && (
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
          customMapStyle={theme as any}
          userInterfaceStyle="dark"
          initialRegion={region}
          onRegionChangeComplete={onRegion}
          showsUserLocation
          showsMyLocationButton={false}
          showsCompass={false}
          toolbarEnabled={false}
          pitchEnabled
        >
          {visibleCells.map((c) => (
            <Polygon
              key={c.h3}
              coordinates={c.polygon.map(([lng, lat]) => ({ latitude: lat, longitude: lng }))}
              fillColor={c.color + (c.state === 'fading' ? '22' : c.relation === 'mine' ? '66' : '44')}
              strokeColor={c.color + (c.state === 'fading' ? '55' : 'CC')}
              strokeWidth={c.relation === 'mine' ? 1.5 : 0.8}
              tappable
              onPress={() => selectCell(c)}
            />
          ))}
          {clusters.map((c, i) => (
            <Marker key={`${c.owner}-${i}`} coordinate={{ latitude: c.lat, longitude: c.lng }} tracksViewChanges={false}>
              <View style={[{ minWidth: 34, height: 34, paddingHorizontal: 6, borderRadius: 17, backgroundColor: c.color + 'CC', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg }, glow(c.color)]}>
                <Text style={{ fontFamily: fonts.displayBold, fontSize: 11, color: colors.bg }}>{compact(c.total)}</Text>
              </View>
            </Marker>
          ))}
          {livePolys.map((p) => (
            <Polygon key={`live-${p.h}`} coordinates={p.coords} fillColor={(me?.color ?? colors.cyan) + '55'} strokeColor={me?.color ?? colors.cyan} strokeWidth={2} lineDashPattern={[4, 4]} />
          ))}
          {tracker.path.length > 1 && <Polyline coordinates={tracker.path} strokeColor={colors.magenta} strokeWidth={4} />}
          {landmarks.map((l) => (
            <Marker key={l.id} coordinate={{ latitude: l.lat, longitude: l.lng }} title={l.name} description={`${l.visited ? 'Visited · ' : ''}+${l.bonus_xp} XP landmark`}>
              <View style={[{ width: 30, height: 30, borderRadius: 8, transform: [{ rotate: '45deg' }], backgroundColor: l.visited ? colors.textMute : colors.gold, alignItems: 'center', justifyContent: 'center' }, glow(colors.gold)]}>
                <Ionicons name="star" size={14} color={colors.bg} style={{ transform: [{ rotate: '-45deg' }] }} />
              </View>
            </Marker>
          ))}
        </MapView>
      )}

      <ExpansionBurst color={me?.color} />

      <SafeAreaView edges={['top']} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} pointerEvents="box-none">
        <View style={{ padding: 12, gap: 10 }} pointerEvents="box-none">
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}>
              <Pill label="All empires" active={layer === 'empires'} onPress={() => setLayer('empires')} />
              <Pill label="Groups" color={colors.purple} active={layer === 'groups'} onPress={() => setLayer('groups')} />
              <Pill label="Mine" color={colors.lime} active={layer === 'mine'} onPress={() => setLayer('mine')} />
            </Row>
          </Row>
          <Row gap={8} style={{ alignSelf: 'flex-end' }}>
            <MapButton icon="earth" onPress={() => setCitiesOpen(true)} />
            <MapButton icon="people" onPress={() => setNearbyOpen(true)} />
            <MapButton icon="locate" onPress={async () => {
              const pos = await Location.getCurrentPositionAsync({});
              mapRef.current?.animateToRegion({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 });
            }} />
          </Row>
        </View>
      </SafeAreaView>

      <View style={{ position: 'absolute', left: 12, right: 12, bottom: 100, gap: 10 }}>
        {selected && !selected.loading && (
          <Card accent={selected.owner?.color ?? colors.textMute}>
            <Row style={{ justifyContent: 'space-between' }}>
              {selected.claimed && selected.owner ? (
                <Pressable onPress={() => router.push(`/user/${selected.owner.id}`)}>
                  <Row gap={10}>
                    <Avatar uri={selected.owner.avatarUrl} name={selected.owner.username} color={selected.owner.color} size={36} />
                    <View>
                      <T bold>{selected.owner.empireName}</T>
                      <T dim size={12}>{selected.group ? `${selected.group.name} · ` : ''}{selected.visitCount} visits · {compact(selected.contributionTotal)} tribute</T>
                    </View>
                  </Row>
                </Pressable>
              ) : <T bold>Unclaimed land — walk here to claim it</T>}
              <Pressable onPress={() => setSelected(null)} hitSlop={10}><Ionicons name="close" size={20} color={colors.textDim} /></Pressable>
            </Row>
            {selected.claimed && selected.owner?.id !== me?.id && (
              <T mute size={12}>Walking through gives the owner tribute and earns you exploration XP. Ownership stays with them.</T>
            )}
          </Card>
        )}

        {tracker.status === 'tracking' || tracker.status === 'finishing' ? (
          <Card accent={colors.magenta}>
            <Row style={{ justifyContent: 'space-between' }}>
              <HudStat label="Time" value={duration(elapsed)} />
              <HudStat label="Distance" value={km(tracker.distanceM)} />
              <HudStat label="Steps" value={compact(tracker.steps)} />
              <HudStat label="New land" value={`+${tracker.newCellsPreview}`} color={me?.color} />
            </Row>
            {tracker.error ? <T color={colors.danger} size={12}>{tracker.error}</T> : null}
            <Button title="Finish" icon="flag" color={colors.magenta} loading={tracker.status === 'finishing'} onPress={finish} />
          </Card>
        ) : (
          <Button title="Start walk / run" icon="walk" onPress={start} loading={tracker.status === 'starting'} style={{ paddingVertical: 18 }} />
        )}
      </View>

      <NearbySheet open={nearbyOpen} onClose={() => setNearbyOpen(false)} region={region} />
      <CitySheet open={citiesOpen} onClose={() => setCitiesOpen(false)} onPick={(lat, lng) => {
        setCitiesOpen(false);
        mapRef.current?.animateToRegion({ latitude: lat, longitude: lng, latitudeDelta: 0.15, longitudeDelta: 0.15 });
      }} />
    </View>
  );
}

function MapButton({ icon, onPress }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: '#0D0D1AE6', borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={20} color={colors.cyan} />
    </Pressable>
  );
}

function HudStat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontFamily: fonts.displayBold, color, fontSize: 17 }}>{value}</Text>
      <T mute size={10} style={{ textTransform: 'uppercase', letterSpacing: 1 }}>{label}</T>
    </View>
  );
}

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#000A' }} onPress={onClose} />
      <View style={{ maxHeight: '70%', backgroundColor: colors.bgElevated, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 12, borderTopWidth: 1, borderColor: colors.border }}>
        <Row style={{ justifyContent: 'space-between' }}><H2>{title}</H2><Pressable onPress={onClose}><Ionicons name="close" size={22} color={colors.textDim} /></Pressable></Row>
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 30 }}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

function NearbySheet({ open, onClose, region }: { open: boolean; onClose: () => void; region: Region | null }) {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    if (open && region) api(`/nearby?lat=${region.latitude}&lng=${region.longitude}`).then(setData).catch(() => {});
  }, [open, region]);
  return (
    <Sheet open={open} onClose={onClose} title="Nearby">
      <T mute size={12}>Shows players active within roughly {data?.approxRadiusKm ?? 4} km. Exact locations are never shared.</T>
      <T bold>Players</T>
      {(data?.players ?? []).length === 0 && <T dim>No one active nearby right now.</T>}
      {(data?.players ?? []).map((p: any) => (
        <Pressable key={p.id} onPress={() => { onClose(); router.push(`/user/${p.id}`); }}>
          <Row gap={10}><Avatar uri={p.avatarUrl} name={p.username} color={p.color} size={34} /><View style={{ flex: 1 }}><T bold>{p.empireName}</T><T dim size={12}>{p.levelTitle} · {compact(p.cellsOwned)} territories</T></View></Row>
        </Pressable>
      ))}
      <T bold>Public groups</T>
      {(data?.groups ?? []).length === 0 && <T dim>No public groups based nearby yet — found one!</T>}
      {(data?.groups ?? []).map((g: any) => (
        <Pressable key={g.id} onPress={() => { onClose(); router.push(`/group/${g.id}`); }}>
          <Row gap={10}><Avatar uri={g.logo_url} name={g.name} color={g.color} size={34} /><View style={{ flex: 1 }}><T bold>{g.name}</T><T dim size={12}>{g.members}/{g.max_members} members · {compact(g.cells_owned)} territories</T></View></Row>
        </Pressable>
      ))}
    </Sheet>
  );
}

function CitySheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (lat: number, lng: number) => void }) {
  const [cities, setCities] = useState<{ id: string; name: string; country: string; lat: number; lng: number }[]>([]);
  useEffect(() => { if (open) api('/cities').then(setCities).catch(() => {}); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Explore cities">
      {cities.map((c) => (
        <Pressable key={c.id} onPress={() => onPick(c.lat, c.lng)}>
          <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}><T bold>{c.name}</T><T dim>{c.country}</T></Row>
        </Pressable>
      ))}
    </Sheet>
  );
}

