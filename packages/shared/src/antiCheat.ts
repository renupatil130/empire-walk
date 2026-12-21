import { ACTIVITY_LIMITS } from './constants';
import { haversine, isValidCoordinate, TrackPoint } from './geo';

export type FraudFlag =
  | 'MOCK_LOCATION'
  | 'TELEPORT'
  | 'VEHICLE_SPEED'
  | 'HIGH_AVERAGE_SPEED'
  | 'STEP_MISMATCH'
  | 'NO_STEPS'
  | 'ROBOTIC_TIMING'
  | 'SYNTHETIC_PATH'
  | 'TIME_ANOMALY'
  | 'POOR_GPS';

export interface ValidSegment {
  from: TrackPoint;
  to: TrackPoint;
  distanceM: number;
  speedMps: number;
}

export interface TrackAnalysis {
  /** 0 (clean) – 100 (certainly fake). */
  fraudScore: number;
  flags: FraudFlag[];
  status: 'verified' | 'flagged' | 'rejected';
  /** Segments that passed per-segment checks; only these count for distance & territory. */
  validSegments: ValidSegment[];
  cleanedPoints: TrackPoint[];
  verifiedDistanceM: number;
  /** Distance discarded because it looked like vehicle travel / teleport. */
  discardedDistanceM: number;
  movingTimeS: number;
  avgSpeedMps: number;
  activityType: 'walk' | 'run';
  /** Metres walked vs metres run (by segment speed). */
  walkDistanceM: number;
  runDistanceM: number;
}

export interface AnalyzeOptions {
  /** Steps reported by the phone's pedometer / health platform for the session window. */
  reportedSteps?: number | null;
  /** True when the device has no step sensor or the user denied motion permission. */
  stepsUnavailable?: boolean;
  /** Server receive time; points timestamped after this (plus slack) are suspicious. */
  now?: number;
}

const FLAG_WEIGHTS: Record<FraudFlag, number> = {
  MOCK_LOCATION: 70,
  TELEPORT: 20,
  VEHICLE_SPEED: 30,
  HIGH_AVERAGE_SPEED: 35,
  STEP_MISMATCH: 35,
  NO_STEPS: 15,
  ROBOTIC_TIMING: 20,
  SYNTHETIC_PATH: 25,
  TIME_ANOMALY: 25,
  POOR_GPS: 10,
};

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stddev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
}

/**
 * Server-side validation of a GPS track. Clients can be modified, so nothing the
 * phone says is trusted blindly: we recompute distance, speed and plausibility here.
 */
export function analyzeTrack(raw: TrackPoint[], opts: AnalyzeOptions = {}): TrackAnalysis {
  const L = ACTIVITY_LIMITS;
  const flags = new Set<FraudFlag>();
  const now = opts.now ?? Date.now();

  // 1. Basic cleaning: valid coords, sort by time, drop duplicates & inaccurate fixes.
  let timeAnomalies = 0;
  const sorted = raw.filter(isValidCoordinate).slice();
  for (let i = 1; i < sorted.length; i++) if (sorted[i].t < sorted[i - 1].t) timeAnomalies++;
  sorted.sort((a, b) => a.t - b.t);
  if (sorted.some((p) => p.t > now + 2 * 60_000)) timeAnomalies++;
  if (timeAnomalies > 0) flags.add('TIME_ANOMALY');

  if (sorted.some((p) => p.mocked)) flags.add('MOCK_LOCATION');

  const accurate = sorted.filter((p) => p.acc == null || p.acc <= L.maxAccuracyM);
  if (sorted.length >= 10 && accurate.length / sorted.length < 0.5) flags.add('POOR_GPS');

  const cleaned: TrackPoint[] = [];
  for (const p of accurate) {
    const prev = cleaned[cleaned.length - 1];
    if (prev && p.t === prev.t) continue;
    if (prev && p.lat === prev.lat && p.lng === prev.lng) continue;
    cleaned.push(p);
  }

  // 2. Per-segment speed checks.
  const validSegments: ValidSegment[] = [];
  let discarded = 0;
  let vehicleDistance = 0;
  let totalDistance = 0;
  let teleports = 0;
  for (let i = 1; i < cleaned.length; i++) {
    const from = cleaned[i - 1];
    const to = cleaned[i];
    const d = haversine(from, to);
    const dt = (to.t - from.t) / 1000;
    totalDistance += d;
    if (dt <= 0) continue;
    const v = d / dt;
    if (d > L.teleportDistanceM && v > L.maxSegmentSpeedMps) {
      teleports++;
      discarded += d;
      continue;
    }
    if (v > L.maxSegmentSpeedMps) {
      vehicleDistance += d;
      discarded += d;
      continue;
    }
    // Long gaps (e.g. signal lost for 10 minutes) are not stitched into territory.
    if (dt > 120 && d > 150) {
      discarded += d;
      continue;
    }
    validSegments.push({ from, to, distanceM: d, speedMps: v });
  }
  if (teleports > 0) flags.add('TELEPORT');
  if (totalDistance > 0 && vehicleDistance / totalDistance > 0.2) flags.add('VEHICLE_SPEED');

  const verifiedDistanceM = validSegments.reduce((a, s) => a + s.distanceM, 0);
  const movingTimeS = validSegments.reduce((a, s) => a + (s.to.t - s.from.t) / 1000, 0);
  const avgSpeedMps = movingTimeS > 0 ? verifiedDistanceM / movingTimeS : 0;
  if (avgSpeedMps > L.maxAverageSpeedMps) flags.add('HIGH_AVERAGE_SPEED');

  // 3. Step / distance consistency.
  if (verifiedDistanceM >= 300) {
    if (opts.reportedSteps != null && opts.reportedSteps > 0) {
      const stride = verifiedDistanceM / opts.reportedSteps;
      if (stride < L.minStrideM || stride > L.maxStrideM) flags.add('STEP_MISMATCH');
    } else if (!opts.stepsUnavailable) {
      flags.add('NO_STEPS');
    }
  }

  // 4. Signs of a scripted / simulated track.
  if (cleaned.length >= 40) {
    const intervals: number[] = [];
    for (let i = 1; i < cleaned.length; i++) intervals.push(cleaned[i].t - cleaned[i - 1].t);
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    // Real phones jitter by tens-hundreds of ms; emulators replay at exact intervals.
    if (mean > 0 && stddev(intervals) / mean < 0.005) flags.add('ROBOTIC_TIMING');

    const accs = cleaned.map((p) => p.acc).filter((a): a is number => a != null);
    const segSpeeds = validSegments.map((s) => s.speedMps);
    const constantAcc = accs.length >= 40 && stddev(accs) === 0;
    const medSpeed = median(segSpeeds);
    const nearMedian = segSpeeds.filter((v) => Math.abs(v - medSpeed) <= medSpeed * 0.01).length;
    const constantSpeed = segSpeeds.length >= 40 && nearMedian / segSpeeds.length > 0.9;
    if (constantAcc && constantSpeed) flags.add('SYNTHETIC_PATH');
  }

  let fraudScore = 0;
  for (const f of flags) fraudScore += FLAG_WEIGHTS[f];
  fraudScore = Math.min(100, fraudScore);

  const status =
    fraudScore >= L.rejectFraudScore ? 'rejected' : fraudScore >= L.flagFraudScore ? 'flagged' : 'verified';

  let walk = 0;
  let run = 0;
  for (const s of validSegments) (s.speedMps >= L.runThresholdMps ? (run += s.distanceM) : (walk += s.distanceM));
  const medianSpeed = median(validSegments.map((s) => s.speedMps));

  return {
    fraudScore,
    flags: [...flags],
    status,
    validSegments,
    cleanedPoints: cleaned,
    verifiedDistanceM,
    discardedDistanceM: discarded,
    movingTimeS,
    avgSpeedMps,
    activityType: medianSpeed >= L.runThresholdMps ? 'run' : 'walk',
    walkDistanceM: walk,
    runDistanceM: run,
  };
}

/**
 * Fastest continuous 5 km (or `targetM`) inside a session, in seconds, using only verified
 * segments. A gap between segments (discarded GPS) breaks continuity. Returns null if the
 * session never covered the distance continuously.
 */
export function fastestSplitS(segments: ValidSegment[], targetM = 5000): number | null {
  let best: number | null = null;
  // Split into continuous runs.
  const runs: ValidSegment[][] = [];
  for (const s of segments) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1].to === s.from) last.push(s);
    else runs.push([s]);
  }
  for (const run of runs) {
    const d: number[] = [0];
    const t: number[] = [run[0].from.t];
    for (const s of run) {
      d.push(d[d.length - 1] + s.distanceM);
      t.push(s.to.t);
    }
    if (d[d.length - 1] < targetM) continue;
    let j = 0;
    for (let i = 0; i < d.length; i++) {
      while (j < d.length && d[j] - d[i] < targetM) j++;
      if (j >= d.length) break;
      // Interpolate the exact moment targetM was reached inside segment j-1 → j.
      const need = targetM - (d[j - 1] - d[i]);
      const segD = d[j] - d[j - 1];
      const tReach = t[j - 1] + (segD > 0 ? (need / segD) * (t[j] - t[j - 1]) : 0);
      const secs = (tReach - t[i]) / 1000;
      if (best == null || secs < best) best = secs;
    }
  }
  return best == null ? null : Math.round(best);
}
