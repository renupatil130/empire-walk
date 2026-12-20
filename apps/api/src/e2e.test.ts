/**
 * End-to-end tests against a real PostGIS database (DATABASE_URL). Run migrations + seed first:
 *   npm run migrate && npm run seed && npm test
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { simulateTrack, TrackPoint } from '@empire/shared';
import { buildApp } from './app';
import { pool } from './db';

let app: FastifyInstance;
const sfx = Math.random().toString(36).slice(2, 7);
// A quiet corner of Pune not used by the demo seed.
const START = { lat: 18.4655, lng: 73.8678 };

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const json = res.body ? JSON.parse(res.body) : null;
  if (res.statusCode >= 400) throw Object.assign(new Error(`${method} ${url} → ${res.statusCode} ${res.body}`), { status: res.statusCode, json });
  return json;
}

async function register(name: string) {
  const r = await call('POST', '/auth/register', undefined, {
    email: `${name}_${sfx}@test.dev`, password: 'password123', username: `${name}_${sfx}`, empireName: `${name} Empire`,
  });
  await call('PATCH', '/me', r.accessToken, { locationConsent: true, cityId: 'pune' });
  return { id: r.userId as string, token: r.accessToken as string };
}

async function walk(token: string, pts: TrackPoint[], steps: number | undefined, extra: object = {}) {
  const s = await call('POST', '/sessions', token, {});
  for (let i = 0; i < pts.length; i += 200) await call('POST', `/sessions/${s.id}/points`, token, { points: pts.slice(i, i + 200) });
  return call('POST', `/sessions/${s.id}/finish`, token, { steps, ...extra });
}

const route = (seed: number, offsetMin = 90) => simulateTrack({
  start: START, legs: [{ bearing: 90, meters: 900 }, { bearing: 0, meters: 600 }], speedMps: 1.4, seed,
  startTime: Date.now() - offsetMin * 60_000,
});

let alice: { id: string; token: string };
let bob: { id: string; token: string };
let admin: string;

beforeAll(async () => {
  app = await buildApp({ logger: false });
  alice = await register('alice');
  bob = await register('bob');
  const a = await call('POST', '/auth/login', undefined, { email: 'admin@test.dev', password: 'adminpass123' }).catch(() => null);
  admin = a?.accessToken;
});

afterAll(async () => {
  await pool.query(`DELETE FROM territory_cells WHERE owner_user_id IN ($1, $2)`, [alice.id, bob.id]);
  await pool.query(`DELETE FROM groups WHERE leader_id IN ($1, $2)`, [alice.id, bob.id]);
  await pool.query(`DELETE FROM users WHERE id IN ($1, $2)`, [alice.id, bob.id]);
  await app.close();
  await pool.end();
});

describe('core territory loop', () => {
  it('requires location consent before tracking', async () => {
    const r = await call('POST', '/auth/register', undefined, { email: `c_${sfx}@test.dev`, password: 'password123', username: `c_${sfx}`, empireName: 'No Consent' });
    await expect(call('POST', '/sessions', r.accessToken, {})).rejects.toMatchObject({ status: 400 });
    await pool.query(`DELETE FROM users WHERE id = $1`, [r.userId]);
  });

  it('claims territory from a verified walk', async () => {
    const s = await walk(alice.token, route(1), 2000);
    expect(s.status).toBe('verified');
    expect(s.newCells).toBeGreaterThan(30);
    expect(s.xpEarned).toBeGreaterThan(0);
    const me = await call('GET', '/me', alice.token);
    expect(me.stats.cellsOwned).toBe(s.newCells);
    expect(me.stats.totalSteps).toBe(2000);
    expect(me.stats.caloriesKcal).toBeGreaterThan(0);
  });

  it('keeps ownership when another player walks through, and rewards the owner', async () => {
    const before = await call('GET', '/me', alice.token);
    const s = await walk(bob.token, route(2, 60), 2000);
    expect(s.status).toBe('verified');
    expect(s.foreignCells).toBeGreaterThan(20);
    expect(s.newCells).toBeLessThan(10);
    const after = await call('GET', '/me', alice.token);
    expect(after.stats.cellsOwned).toBe(before.stats.cellsOwned);
    expect(after.stats.contributionPoints).toBeGreaterThan(before.stats.contributionPoints);
    const notes = await call('GET', '/notifications', alice.token);
    expect(notes.items.some((n: any) => n.type === 'territory_contribution')).toBe(true);
  });

  it('only pays contributions once per visitor per cell per day', async () => {
    const before = (await call('GET', '/me', alice.token)).stats.contributionPoints;
    const s = await walk(bob.token, route(3, 30), 2000);
    // GPS noise can graze a cell or two not visited earlier; everything else was already paid today.
    expect(s.foreignCells).toBeLessThanOrEqual(3);
    expect((await call('GET', '/me', alice.token)).stats.contributionPoints).toBe(before + s.foreignCells * 5);
  });

  it('returns hex cells for the map viewport', async () => {
    const bbox = `${START.lng - 0.002},${START.lat - 0.002},${START.lng + 0.012},${START.lat + 0.008}`;
    const t = await call('GET', `/territory?bbox=${bbox}`, alice.token);
    expect(t.mode).toBe('cells');
    const mine = t.cells.filter((c: any) => c.relation === 'mine');
    expect(mine.length).toBeGreaterThan(20);
    expect(mine[0].polygon.length).toBe(7);
  });
});

describe('anti-cheat', () => {
  it('rejects mock locations and grants nothing', async () => {
    const pts = route(4, 20).map((p, i) => (i === 10 ? { ...p, mocked: true } : p));
    const before = await call('GET', '/me', bob.token);
    const s = await walk(bob.token, pts, 2000);
    expect(s.status).toBe('rejected');
    const after = await call('GET', '/me', bob.token);
    expect(after.stats.totalDistanceM).toBe(before.stats.totalDistanceM);
  });

  it('holds territory from flagged sessions until an admin approves', async () => {
    const pts = simulateTrack({ start: { lat: START.lat + 0.01, lng: START.lng }, legs: [{ bearing: 90, meters: 800 }], speedMps: 1.4, seed: 9, startTime: Date.now() - 15 * 60_000 });
    const s = await walk(bob.token, pts, 40); // stride of 20 m → step mismatch → flagged
    expect(s.status).toBe('flagged');
    expect(s.newCells).toBe(0);
    if (!admin) return;
    const list = await call('GET', '/admin/sessions/suspicious', admin);
    expect(list.some((x: any) => x.id === s.id)).toBe(true);
    await call('POST', `/admin/sessions/${s.id}/review`, admin, { decision: 'approve' });
    const after = await call('GET', `/sessions/${s.id}`, bob.token);
    expect(after.status).toBe('verified');
    expect(after.newCells).toBeGreaterThan(10);
  });
});

describe('groups, social, leaderboards', () => {
  it('builds a shared group empire', async () => {
    const g = await call('POST', '/groups', alice.token, { name: `Walkers ${sfx}`, isPublic: true, home: START });
    await call('POST', `/groups/${g.id}/join`, bob.token);
    const pts = simulateTrack({ start: { lat: START.lat - 0.01, lng: START.lng }, legs: [{ bearing: 90, meters: 700 }], speedMps: 1.4, seed: 11, startTime: Date.now() - 10 * 60_000 });
    const s = await walk(bob.token, pts, 950);
    expect(s.newCells).toBeGreaterThan(10);
    const detail = await call('GET', `/groups/${g.id}`, alice.token);
    expect(detail.memberList).toHaveLength(2);
    expect(detail.cellsOwned).toBe(s.newCells);
    expect(detail.totalDistanceM).toBeGreaterThan(600);
    const nearby = await call('GET', `/nearby?lat=${START.lat}&lng=${START.lng}`, alice.token);
    expect(nearby.groups.some((x: any) => x.id === g.id)).toBe(true);
    expect(JSON.stringify(nearby)).not.toMatch(/"lat"/);
  });

  it('supports follow, like and comment with notifications', async () => {
    await call('POST', `/users/${alice.id}/follow`, bob.token);
    const feed = await call('GET', '/feed', bob.token);
    const post = feed.find((p: any) => p.user_id === alice.id);
    expect(post).toBeTruthy();
    await call('POST', `/posts/${post.id}/like`, bob.token);
    await call('POST', `/posts/${post.id}/comments`, bob.token, { body: 'Long live the empire!' });
    const notes = await call('GET', '/notifications', alice.token);
    const types = notes.items.map((n: any) => n.type);
    expect(types).toEqual(expect.arrayContaining(['follow', 'like', 'comment']));
  });

  it('runs a group-vs-group battle with live scores', async () => {
    const carol = await register('carol');
    try {
      const rival = await call('POST', '/groups', carol.token, { name: `Rivals ${sfx}` });
      const battle = await call('POST', '/battles', alice.token, { opponentGroupId: rival.id, days: 3 });
      expect(battle.status).toBe('pending');
      await expect(call('POST', `/battles/${battle.id}/respond`, alice.token, { accept: true })).rejects.toMatchObject({ status: 403 });
      await call('POST', `/battles/${battle.id}/respond`, carol.token, { accept: true });
      const pts = simulateTrack({ start: { lat: START.lat - 0.02, lng: START.lng }, legs: [{ bearing: 90, meters: 600 }], speedMps: 1.4, seed: 21, startTime: Date.now() - 9 * 60_000 });
      await walk(carol.token, pts, 800);
      const b = await call('GET', `/battles/${battle.id}`, carol.token);
      expect(b.status).toBe('active');
      expect(b.scores.find((s: any) => s.groupId === rival.id).score).toBeGreaterThan(5);
    } finally {
      await pool.query(`DELETE FROM territory_cells WHERE owner_user_id = $1`, [carol.id]);
      await pool.query(`DELETE FROM groups WHERE leader_id = $1`, [carol.id]);
      await pool.query(`DELETE FROM users WHERE id = $1`, [carol.id]);
    }
  });

  it('ranks empires and tracks challenges', async () => {
    const lb = await call('GET', '/leaderboards/empires?cityId=pune', alice.token);
    expect(lb.rows.length).toBeGreaterThan(0);
    const ch = await call('GET', '/challenges', alice.token);
    const daily = ch.find((c: any) => c.metric === 'distance_m' && c.period === 'daily');
    expect(daily.progress).toBeGreaterThan(1000);
    const ach = await call('GET', '/me/achievements', alice.token);
    expect(ach.find((a: any) => a.key === 'first_claim').earnedAt).toBeTruthy();
  });
});
