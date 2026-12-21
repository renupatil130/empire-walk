import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { latLngToCell } from 'h3-js';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { haversine, TERRITORY_H3_RES, TrackPoint } from '@empire/shared';
import { api, getAccessToken, loadTokens } from './api/client';
import type { Session } from './api/types';
import { requestMotionPermission, startLiveSteps, stepSensorAvailable, stepsBetween, stopLiveSteps } from './health';

/**
 * GPS session tracking. Points are buffered in AsyncStorage (survives app restarts) and uploaded
 * in batches; the server does all verification and territory claiming. While walking we preview
 * newly entered hex cells locally so the map can animate the empire expanding in real time.
 */

const TRACK_TASK = 'empire-track';
const AUTO_TASK = 'empire-auto-detect';
const QUEUE_KEY = 'ew.queue';
const STATE_KEY = 'ew.tracker';
const AUTO_KEY = 'ew.autoDetect';

export type TrackerStatus = 'idle' | 'starting' | 'tracking' | 'finishing';

interface TrackerState {
  status: TrackerStatus;
  sessionId: string | null;
  source: 'manual' | 'auto';
  startedAt: number | null;
  distanceM: number;
  steps: number;
  path: { latitude: number; longitude: number }[];
  current: { latitude: number; longitude: number } | null;
  liveCells: string[];
  newCellsPreview: number;
  lastResult: Session | null;
  error: string | null;
}

let state: TrackerState = {
  status: 'idle', sessionId: null, source: 'manual', startedAt: null, distanceM: 0, steps: 0, path: [], current: null,
  liveCells: [], newCellsPreview: 0, lastResult: null, error: null,
};
const listeners = new Set<() => void>();
const expandListeners = new Set<(cell: string) => void>();
const knownCells = new Set<string>();
const liveCellSet = new Set<string>();
let flushTimer: ReturnType<typeof setInterval> | null = null;
let lastPoint: TrackPoint | null = null;

function set(patch: Partial<TrackerState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const getTrackerState = () => state;
export const useTracker = () => useSyncExternalStore(subscribe, getTrackerState);

/** Fired when the walker enters a hex that nobody owns yet (preview; the server confirms on finish). */
export function onExpand(fn: (cell: string) => void) {
  expandListeners.add(fn);
  return () => {
    expandListeners.delete(fn);
  };
}

/** Let the tracker know which cells are already owned, so previews only count truly new land. */
export function setKnownCells(cells: Iterable<string>) {
  for (const c of cells) knownCells.add(c);
}

function toPoint(l: Location.LocationObject): TrackPoint {
  return {
    lat: l.coords.latitude, lng: l.coords.longitude, t: l.timestamp,
    acc: l.coords.accuracy ?? undefined, alt: l.coords.altitude ?? undefined, spd: l.coords.speed ?? undefined,
    mocked: (l as any).mocked === true,
  };
}

async function enqueue(points: TrackPoint[]) {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  const q: TrackPoint[] = raw ? JSON.parse(raw) : [];
  q.push(...points);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(q));
}

async function flush(sessionId: string) {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  const q: TrackPoint[] = raw ? JSON.parse(raw) : [];
  if (!q.length) return;
  if (!getAccessToken()) await loadTokens();
  for (let i = 0; i < q.length; i += 500) {
    await api(`/sessions/${sessionId}/points`, { body: { points: q.slice(i, i + 500), steps: state.steps || undefined } });
  }
  // Only drop what we uploaded; new points may have arrived meanwhile.
  const now = await AsyncStorage.getItem(QUEUE_KEY);
  const rest: TrackPoint[] = now ? JSON.parse(now) : [];
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rest.slice(q.length)));
}

function ingest(points: TrackPoint[]) {
  let distance = state.distanceM;
  const path = state.path.slice(-2000);
  let preview = state.newCellsPreview;
  for (const p of points) {
    if (p.acc != null && p.acc > 35) continue;
    if (lastPoint) {
      const d = haversine(lastPoint, p);
      const dt = (p.t - lastPoint.t) / 1000;
      if (dt > 0 && d / dt < 6.5) distance += d;
    }
    lastPoint = p;
    path.push({ latitude: p.lat, longitude: p.lng });
    const cell = latLngToCell(p.lat, p.lng, TERRITORY_H3_RES);
    if (!liveCellSet.has(cell)) {
      liveCellSet.add(cell);
      if (!knownCells.has(cell)) {
        preview++;
        expandListeners.forEach((fn) => fn(cell));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    }
  }
  const last = path[path.length - 1] ?? null;
  set({ distanceM: distance, path, current: last, liveCells: [...liveCellSet], newCellsPreview: preview });
}

TaskManager.defineTask(TRACK_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const points = ((data as any).locations as Location.LocationObject[]).map(toPoint);
  await enqueue(points);
  ingest(points);
});

export async function ensurePermissions(background: boolean) {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') throw new Error('Location permission is needed to track your walk.');
  if (background) {
    const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
    return bg?.status === 'granted';
  }
  return false;
}

export async function startSession(source: 'manual' | 'auto' = 'manual') {
  if (state.status === 'tracking' || state.status === 'starting') return;
  set({ status: 'starting', error: null, lastResult: null });
  try {
    await ensurePermissions(true);
    await requestMotionPermission();
    const s = await api<{ id: string; resumed: boolean }>('/sessions', { body: { source } });
    const startedAt = Date.now();
    await AsyncStorage.setItem(STATE_KEY, JSON.stringify({ sessionId: s.id, startedAt, source }));
    if (!s.resumed) await AsyncStorage.removeItem(QUEUE_KEY);
    lastPoint = null;
    liveCellSet.clear();
    set({ status: 'tracking', sessionId: s.id, source, startedAt, distanceM: 0, steps: 0, path: [], liveCells: [], newCellsPreview: 0 });
    startLiveSteps((n) => set({ steps: n }));
    await Location.startLocationUpdatesAsync(TRACK_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 3000,
      distanceInterval: 4,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Empire Walk is tracking',
        notificationBody: 'Your route is expanding your empire.',
        notificationColor: '#FF6A00',
      },
    });
    flushTimer = setInterval(() => flush(s.id).catch(() => {}), 15_000);
  } catch (e: any) {
    set({ status: 'idle', error: e?.message ?? 'Could not start tracking' });
    throw e;
  }
}

export async function finishSession(): Promise<Session | null> {
  if (!state.sessionId) return null;
  const sessionId = state.sessionId;
  set({ status: 'finishing' });
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) await Location.stopLocationUpdatesAsync(TRACK_TASK);
    if (flushTimer) clearInterval(flushTimer);
    flushTimer = null;
    await flush(sessionId);
    const steps = await stepsBetween(new Date(state.startedAt ?? Date.now()), new Date());
    stopLiveSteps();
    const result = await api<Session>(`/sessions/${sessionId}/finish`, {
      body: { steps: steps ?? undefined, stepsUnavailable: steps == null || !(await stepSensorAvailable()) },
    });
    await AsyncStorage.multiRemove([STATE_KEY, QUEUE_KEY]);
    for (const c of liveCellSet) knownCells.add(c);
    set({ status: 'idle', sessionId: null, startedAt: null, lastResult: result });
    return result;
  } catch (e: any) {
    // Keep the queue so a retry can finish later.
    set({ status: 'tracking', error: e?.message ?? 'Could not finish, check your connection and try again' });
    throw e;
  }
}

export async function discardSession() {
  if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) await Location.stopLocationUpdatesAsync(TRACK_TASK);
  if (flushTimer) clearInterval(flushTimer);
  stopLiveSteps();
  if (state.sessionId) await api(`/sessions/${state.sessionId}`, { method: 'DELETE' }).catch(() => {});
  await AsyncStorage.multiRemove([STATE_KEY, QUEUE_KEY]);
  set({ status: 'idle', sessionId: null, startedAt: null, path: [], distanceM: 0, newCellsPreview: 0 });
}

/** Restore an in-progress session after the app was killed or reloaded. */
export async function restoreSession() {
  const raw = await AsyncStorage.getItem(STATE_KEY);
  if (!raw) return;
  const saved = JSON.parse(raw) as { sessionId: string; startedAt: number; source: 'manual' | 'auto' };
  const active = await api<{ id: string } | null>('/sessions/active').catch(() => null);
  if (!active || active.id !== saved.sessionId) {
    await AsyncStorage.multiRemove([STATE_KEY, QUEUE_KEY]);
    return;
  }
  set({ status: 'tracking', sessionId: saved.sessionId, startedAt: saved.startedAt, source: saved.source });
  startLiveSteps((n) => set({ steps: n }));
  if (!(await Location.hasStartedLocationUpdatesAsync(TRACK_TASK))) await startSessionUpdatesOnly();
  flushTimer = setInterval(() => flush(saved.sessionId).catch(() => {}), 15_000);
}

async function startSessionUpdatesOnly() {
  await Location.startLocationUpdatesAsync(TRACK_TASK, {
    accuracy: Location.Accuracy.BestForNavigation, timeInterval: 3000, distanceInterval: 4,
    activityType: Location.ActivityType.Fitness, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'Empire Walk is tracking', notificationBody: 'Your route is expanding your empire.' },
  });
}

// ───────────── Automatic activity detection (opt-in) ─────────────
// A low-power background watcher; when the user has been moving at walking/running speed for
// ~2 minutes it starts a session, and it finishes the session after ~5 minutes without movement.

let autoMoving: { since: number; last: number } | null = null;

TaskManager.defineTask(AUTO_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const locs = (data as any).locations as Location.LocationObject[];
  const l = locs[locs.length - 1];
  if (!l) return;
  const speed = l.coords.speed ?? 0;
  const moving = speed >= 0.8 && speed <= 4.5;
  const now = l.timestamp;
  if (moving) {
    autoMoving = autoMoving ? { ...autoMoving, last: now } : { since: now, last: now };
    if (state.status === 'idle' && now - autoMoving.since > 120_000) {
      if (!getAccessToken()) await loadTokens();
      await startSession('auto').catch(() => {});
    }
  } else if (autoMoving && now - autoMoving.last > 300_000) {
    autoMoving = null;
    if (state.status === 'tracking' && state.source === 'auto') await finishSession().catch(() => {});
  }
});

export async function setAutoDetect(enabled: boolean) {
  await AsyncStorage.setItem(AUTO_KEY, enabled ? '1' : '0');
  const running = await Location.hasStartedLocationUpdatesAsync(AUTO_TASK).catch(() => false);
  if (enabled && !running) {
    const bg = await ensurePermissions(true);
    if (!bg) throw new Error('Allow location "Always" to auto-detect walks.');
    await Location.startLocationUpdatesAsync(AUTO_TASK, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: 25,
      deferredUpdatesInterval: 60_000,
      activityType: Location.ActivityType.Fitness,
      pausesUpdatesAutomatically: Platform.OS === 'ios',
      foregroundService: { notificationTitle: 'Empire Walk auto-detect', notificationBody: 'Walks will be tracked automatically.' },
    });
  } else if (!enabled && running) {
    await Location.stopLocationUpdatesAsync(AUTO_TASK);
  }
}

export async function getAutoDetect() {
  return (await AsyncStorage.getItem(AUTO_KEY)) === '1';
}

/** Upload buffered points right away (used before collecting coins so the server sees where you are). */
export async function flushNow() {
  if (state.sessionId) await flush(state.sessionId);
}
