import { describe, expect, it } from 'vitest';
import { analyzeTrack } from './antiCheat';
import { simulateTrack } from './simulate';
import { segmentsToCells } from './territory';
import { levelFor, progressToNext } from './progression';

const PUNE = { lat: 18.5204, lng: 73.8567 };

describe('analyzeTrack', () => {
  it('verifies a realistic walk and converts it into contiguous cells', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 90, meters: 1200 }, { bearing: 0, meters: 800 }], speedMps: 1.4 });
    const a = analyzeTrack(pts, { reportedSteps: 2700, now: pts[pts.length - 1].t });
    expect(a.status).toBe('verified');
    expect(a.flags).toEqual([]);
    expect(a.activityType).toBe('walk');
    expect(a.verifiedDistanceM).toBeGreaterThan(1900);
    const cells = segmentsToCells(a.validSegments);
    expect(cells.length).toBeGreaterThan(40);
    expect(new Set(cells).size).toBe(cells.length);
  });

  it('classifies a run', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 45, meters: 3000 }], speedMps: 3.2 });
    const a = analyzeTrack(pts, { reportedSteps: 2600, now: Date.now() });
    expect(a.activityType).toBe('run');
    expect(a.status).toBe('verified');
  });

  it('rejects mock locations', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 90, meters: 1000 }], speedMps: 1.4 });
    pts[5].mocked = true;
    expect(analyzeTrack(pts, { reportedSteps: 1300 }).status).toBe('rejected');
  });

  it('rejects driving and discards the vehicle distance', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 90, meters: 8000 }], speedMps: 12 });
    const a = analyzeTrack(pts, { stepsUnavailable: true });
    expect(a.flags).toContain('VEHICLE_SPEED');
    expect(a.verifiedDistanceM).toBeLessThan(500);
    expect(a.status).not.toBe('verified');
  });

  it('flags teleports and step mismatch', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 90, meters: 1500 }], speedMps: 1.4 });
    const jumped = pts.map((p, i) => (i > 200 ? { ...p, lat: p.lat + 0.05 } : p));
    const a = analyzeTrack(jumped, { reportedSteps: 40 });
    expect(a.flags).toEqual(expect.arrayContaining(['TELEPORT', 'STEP_MISMATCH']));
  });

  it('rejects a perfectly synthetic replayed track', () => {
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 90, meters: 2000 }], speedMps: 1.5, realistic: false });
    const a = analyzeTrack(pts, { reportedSteps: 2600 });
    expect(a.flags).toEqual(expect.arrayContaining(['ROBOTIC_TIMING', 'SYNTHETIC_PATH']));
    expect(a.status).not.toBe('verified');
  });
});

describe('progression', () => {
  it('requires all milestones for a level', () => {
    expect(levelFor({ xp: 50_000, cells: 10, distanceKm: 5 }).level).toBe(1);
    expect(levelFor({ xp: 13_000, cells: 600, distanceKm: 120 }).title).toBe('Kingdom Builder');
    const p = progressToNext({ xp: 1000, cells: 75, distanceKm: 15 });
    expect(p?.next.level).toBe(2);
    expect(p?.overall).toBeCloseTo(0.5);
  });
});

describe('fastestSplitS', () => {
  it('finds the fastest 5 km inside a longer run', async () => {
    const { fastestSplitS } = await import('./antiCheat');
    // 2 km warm-up walk, then 6 km run at 3.33 m/s (5:00/km) → 5 km in ~1500 s.
    const pts = simulateTrack({ start: PUNE, legs: [{ bearing: 0, meters: 2000 }], speedMps: 1.4, realistic: false, intervalS: 3, startTime: 0 });
    const run = simulateTrack({ start: { lat: pts[pts.length - 1].lat, lng: pts[pts.length - 1].lng }, legs: [{ bearing: 0, meters: 6000 }], speedMps: 3.333, realistic: false, intervalS: 3, startTime: pts[pts.length - 1].t });
    const a = analyzeTrack([...pts, ...run.slice(1)], { reportedSteps: 7000, now: Date.now() + 1e12 });
    const s = fastestSplitS(a.validSegments);
    expect(s).toBeGreaterThan(1480);
    expect(s).toBeLessThan(1520);
    expect(fastestSplitS(a.validSegments, 50_000)).toBeNull();
  });
});
