/**
 * End-to-end tests for coins, ads, redemptions, chat and regional rankings (needs PostGIS with
 * migrations, seed and the India regions import).
 */
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { simulateTrack, TrackPoint } from '@empire/shared';
import { buildApp } from './app';
import { pool } from './db';
import { creditAd, verifySsv } from './services/ads';
import { goldWindow, silverWindow } from './services/coins';
import { parseOverpass, thinSpots } from './services/osm';
import { invalidateRules } from './services/rules';

let app: FastifyInstance;
const sfx = Math.random().toString(36).slice(2, 7);
const SPOT = { lat: 18.5308, lng: 73.8475 }; // a park-ish point in Pune
let admin: string;
let users: { id: string; token: string }[] = [];

async function call(method: string, url: string, token?: string, body?: unknown) {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const json = res.body ? JSON.parse(res.body) : null;
  if (res.statusCode >= 400) throw Object.assign(new Error(`${method} ${url} → ${res.statusCode} ${res.body}`), { status: res.statusCode, json });
  return json;
}

async function register(name: string) {
  const r = await call('POST', '/auth/register', undefined, { email: `${name}_${sfx}@test.dev`, password: 'password123', username: `${name}_${sfx}`, empireName: `${name} Realm` });
  await call('PATCH', '/me', r.accessToken, { locationConsent: true, cityId: 'pune' });
  const u = { id: r.userId as string, token: r.accessToken as string };
  users.push(u);
  return u;
}

/** Walk toward the spot, upload points as we go (like the app does), finishing right at it. */
function approach(target = SPOT, meters = 600, seed = 1, endAgoMs = 5_000): TrackPoint[] {
  const start = { lat: target.lat - meters / 111_320, lng: target.lng };
  const pts = simulateTrack({ start, legs: [{ bearing: 0, meters }], speedMps: 1.4, seed, startTime: 0 });
  const shift = Date.now() - endAgoMs - pts[pts.length - 1].t;
  return pts.map((p) => ({ ...p, t: p.t + shift }));
}

beforeAll(async () => {
  app = await buildApp({ logger: false });
  admin = (await call('POST', '/auth/login', undefined, { email: 'admin@test.dev', password: 'adminpass123' })).accessToken;
  await call('PUT', '/admin/rules', admin, { cashoutMinAccountDays: 0, minCashoutPaise: 100 });
  invalidateRules();
});

afterAll(async () => {
  await call('PUT', '/admin/rules', admin, { cashoutMinAccountDays: 14, minCashoutPaise: 10000 }).catch(() => {});
  const ids = users.map((u) => u.id);
  await pool.query(`DELETE FROM territory_cells WHERE owner_user_id = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM groups WHERE leader_id = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM users WHERE id = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM coin_spots WHERE name LIKE $1`, [`%${sfx}%`]);
  await pool.query(`DELETE FROM partners WHERE name LIKE $1`, [`%${sfx}%`]);
  await pool.query(`DELETE FROM offers WHERE id IN (SELECT offer_id FROM coupon_codes WHERE code LIKE $1)`, [`%${sfx}%`]);
  await app.close();
  await pool.end();
});

describe('coin schedule', () => {
  it('opens gold only on Sundays (India time) and silver in 2-day windows', () => {
    const sunday = Date.UTC(2026, 11, 20, 6, 0); // Sun 20 Dec 2026, 11:30 IST
    const tuesday = Date.UTC(2026, 11, 22, 6, 0);
    expect(goldWindow(sunday).live).toBe(true);
    expect(goldWindow(sunday).start.toISOString()).toBe('2026-12-19T18:30:00.000Z');
    expect(goldWindow(tuesday).live).toBe(false);
    expect(goldWindow(tuesday).next.toISOString()).toBe('2026-12-26T18:30:00.000Z');
    const s = silverWindow(tuesday);
    expect(s.end.getTime() - s.start.getTime()).toBe(2 * 86_400_000);
  });
});

describe('gold & silver coin spots', () => {
  let spotId: string;
  it('admin places a spot; players see a live silver drop nearby', async () => {
    const r = await call('POST', '/admin/coin-spots', admin, { name: `Test Garden ${sfx}`, lat: SPOT.lat, lng: SPOT.lng, radiusM: 40 });
    spotId = r.id;
    const u = await register('collector');
    const near = await call('GET', `/coins/nearby?lat=${SPOT.lat}&lng=${SPOT.lng}`, u.token);
    const silver = near.drops.find((d: any) => d.spotId === spotId && d.kind === 'silver');
    expect(silver).toBeTruthy();
    expect(silver.collected).toBe(false);
  });

  it('requires physical presence verified from the uploaded track, then credits on a verified walk', async () => {
    const u = users[0];
    const near = await call('GET', `/coins/nearby?lat=${SPOT.lat}&lng=${SPOT.lng}`, u.token);
    const drop = near.drops.find((d: any) => d.spotId === spotId && d.kind === 'silver');
    const s = await call('POST', '/sessions', u.token, {});
    const pts = approach();
    // Only the first half uploaded → still ~300 m away.
    await call('POST', `/sessions/${s.id}/points`, u.token, { points: pts.slice(0, Math.floor(pts.length / 2)).map((p) => ({ ...p, t: p.t })) }).catch(() => {});
    await expect(call('POST', '/coins/claim', u.token, { dropId: drop.dropId, sessionId: s.id })).rejects.toMatchObject({ status: 400 });
    await call('POST', `/sessions/${s.id}/points`, u.token, { points: pts.slice(Math.floor(pts.length / 2)) });
    const claim = await call('POST', '/coins/claim', u.token, { dropId: drop.dropId, sessionId: s.id });
    expect(claim).toMatchObject({ collected: true, kind: 'silver', pending: true });
    await expect(call('POST', '/coins/claim', u.token, { dropId: drop.dropId, sessionId: s.id })).rejects.toMatchObject({ status: 409 });
    let w = await call('GET', '/me/wallet', u.token);
    expect(w.silver).toBe(0);
    expect(w.pending.silver).toBe(claim.amount);
    const done = await call('POST', `/sessions/${s.id}/finish`, u.token, { steps: 800 });
    expect(done.status).toBe('verified');
    w = await call('GET', '/me/wallet', u.token);
    expect(w.silver).toBe(claim.amount);
    expect(w.ledger.find((l: any) => l.kind === 'silver')).toMatchObject({ reason: 'coin_spot', amount: claim.amount });
  });

  it('voids coins collected on a walk that is rejected as fake', async () => {
    const u = await register('spoofer');
    const near = await call('GET', `/coins/nearby?lat=${SPOT.lat}&lng=${SPOT.lng}`, u.token);
    const drop = near.drops.find((d: any) => d.spotId === spotId && d.kind === 'silver');
    const s = await call('POST', '/sessions', u.token, {});
    const pts = approach(SPOT, 600, 3);
    await call('POST', `/sessions/${s.id}/points`, u.token, { points: pts });
    await call('POST', '/coins/claim', u.token, { dropId: drop.dropId, sessionId: s.id });
    // Later in the same walk a mock-location fix appears → the whole walk is rejected.
    const later = { ...pts[pts.length - 1], t: Date.now(), mocked: true };
    await call('POST', `/sessions/${s.id}/points`, u.token, { points: [later] });
    const done = await call('POST', `/sessions/${s.id}/finish`, u.token, { steps: 800 });
    expect(done.status).toBe('rejected');
    const w = await call('GET', '/me/wallet', u.token);
    expect(w.silver).toBe(0);
    expect(w.pending.silver).toBeUndefined();
  });

  it('turns OpenStreetMap public places into spots, skipping private ones', () => {
    const spots = parseOverpass({ elements: [
      { type: 'way', id: 1, center: { lat: 18.5, lng: 73.8, lon: 73.8 }, tags: { leisure: 'park', name: 'Peace Park' } },
      { type: 'node', id: 2, lat: 18.5001, lon: 73.8001, tags: { historic: 'monument', name: 'Old Gate' } },
      { type: 'way', id: 3, center: { lat: 18.6, lon: 73.9 }, tags: { leisure: 'park', name: 'Club Lawn', access: 'private' } },
      { type: 'node', id: 4, lat: 18.7, lon: 73.9, tags: { leisure: 'park' } },
    ] });
    expect(spots.map((s) => s.name)).toEqual(['Peace Park', 'Old Gate']);
    expect(thinSpots(spots).map((s) => s.name)).toEqual(['Old Gate']); // 15 m apart → keep the monument
  });
});

describe('bronze coins from rewarded ads', () => {
  it('only credits through a correctly signed AdMob callback, with a daily cap', async () => {
    const u = await register('viewer');
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const keys = async () => new Map([['1234', publicKey.export({ type: 'spki', format: 'pem' }) as string]]);
    const sign = (qs: string) => `${qs}&signature=${crypto.sign('sha256', Buffer.from(qs), privateKey).toString('base64url')}&key_id=1234`;

    const start = await call('POST', '/ads/bronze/start', u.token, {});
    const qs = `ad_network=5450213213286189855&ad_unit=1234567890&custom_data=${start.nonce}&reward_amount=1&reward_item=Bronze&timestamp=${Date.now()}&transaction_id=tx-${sfx}-1&user_id=${u.id}`;
    const params = await verifySsv(sign(qs), keys);
    await expect(verifySsv(sign(qs).replace('reward_amount=1', 'reward_amount=99'), keys)).rejects.toMatchObject({ status: 403 });
    expect(await creditAd(params)).toMatchObject({ credited: true, amount: 10 });
    expect(await creditAd(params)).toMatchObject({ duplicate: true });
    expect((await call('GET', '/me/wallet', u.token)).bronze).toBe(10);
    for (let i = 2; i <= 5; i++) {
      const s = await call('POST', '/ads/bronze/start', u.token, {});
      await creditAd({ custom_data: s.nonce, transaction_id: `tx-${sfx}-${i}`, user_id: u.id });
    }
    await expect(call('POST', '/ads/bronze/start', u.token, {})).rejects.toMatchObject({ status: 400 });
    expect((await call('GET', '/me/wallet', u.token)).bronze).toBe(50);
  });
});

describe('redemptions', () => {
  it('blocks bronze from buying gift cards or >25% discounts (AdMob policy)', async () => {
    await expect(call('POST', '/admin/offers', admin, { kind: 'gift_coupon', title: 'Bronze gift card', coinKind: 'bronze', coinCost: 10, codes: ['ABCD1'] }))
      .rejects.toMatchObject({ status: 400 });
    await expect(call('POST', '/admin/offers', admin, { kind: 'shop_offer', title: 'Half off', coinKind: 'bronze', coinCost: 10, discountPct: 50 }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('redeems a nearby partner discount with bronze and a gift coupon with silver', async () => {
    const viewer = users.find((u) => (u as any).id && u === users[2])!;
    const p = await call('POST', '/admin/partners', admin, { name: `Chai Point ${sfx}`, lat: 18.531, lng: 73.848 });
    const shop = await call('POST', '/admin/offers', admin, { partnerId: p.id, kind: 'shop_offer', title: '20% off chai', coinKind: 'bronze', coinCost: 30, discountPct: 20 });
    const offers = await call('GET', `/offers?lat=${SPOT.lat}&lng=${SPOT.lng}`, viewer.token);
    expect(offers.find((o: any) => o.id === shop.id).distance_m).toBeLessThan(200);
    const r = await call('POST', `/offers/${shop.id}/redeem`, viewer.token, {});
    expect(r.coupon_code).toMatch(/^EW-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect((await call('GET', '/me/wallet', viewer.token)).bronze).toBe(20);
    await expect(call('POST', `/offers/${shop.id}/redeem`, viewer.token, {})).rejects.toMatchObject({ status: 409 });
    const v = await call('POST', '/admin/coupons/verify', admin, { code: r.coupon_code, markUsed: true });
    expect(v.status).toBe('used');

    const collector = users[0];
    const gift = await call('POST', '/admin/offers', admin, { kind: 'gift_coupon', title: '₹50 voucher', coinKind: 'silver', coinCost: 5, valuePaise: 5000, codes: [`GIFT-${sfx}-A`] });
    const g = await call('POST', `/offers/${gift.id}/redeem`, collector.token, {});
    expect(g.coupon_code).toBe(`GIFT-${sfx}-A`);
  });

  it('cash-out needs verified KYC, holds coins, and refunds them if rejected', async () => {
    const u = users[0];
    await pool.query(`UPDATE users SET gold_coins = 40 WHERE id = $1`, [u.id]); // as if collected on Sundays
    await expect(call('POST', '/redemptions/cash', u.token, { gold: 10, silver: 0 })).rejects.toMatchObject({ status: 403 });
    await expect(call('PUT', '/me/kyc', u.token, { fullName: 'Asha Patil', pan: 'BAD', upiId: 'asha@okhdfc', consent: true })).rejects.toMatchObject({ status: 400 });
    await call('PUT', '/me/kyc', u.token, { fullName: 'Asha Patil', pan: `ABCDE${String(Math.floor(Math.random() * 9000) + 1000)}F`, upiId: `asha.${sfx}@okhdfc`, consent: true });
    const k = await call('GET', '/me/kyc', u.token);
    expect(k.upi).toMatch(/^as•+@okhdfc$/);
    await call('PATCH', `/admin/kyc/${u.id}`, admin, { status: 'verified' });

    const r1 = await call('POST', '/redemptions/cash', u.token, { gold: 30, silver: 0 });
    expect(r1).toMatchObject({ status: 'pending', value_paise: 3000 });
    expect((await call('GET', '/me/wallet', u.token)).gold).toBe(10);
    await call('POST', `/admin/redemptions/${r1.id}/reject`, admin, { note: 'Test' });
    expect((await call('GET', '/me/wallet', u.token)).gold).toBe(40);

    const r2 = await call('POST', '/redemptions/cash', u.token, { gold: 20, silver: 0 });
    expect((await call('POST', `/admin/redemptions/${r2.id}/approve`, admin, {})).status).toBe('approved');
    await expect(call('POST', `/admin/redemptions/${r2.id}/mark_paid`, admin, {})).rejects.toMatchObject({ status: 400 });
    await call('POST', `/admin/redemptions/${r2.id}/mark_paid`, admin, { reference: 'UTR123456' });
    const mine = await call('GET', '/redemptions', u.token);
    expect(mine.find((x: any) => x.id === r2.id).status).toBe('paid');
    const eco = await call('GET', '/admin/economy', admin);
    expect(eco.payoutProvider).toBe('manual');
  });
});

describe('alliance war council chat', () => {
  it('lets members chat and rally, announces events, and keeps outsiders out', async () => {
    const [a, b] = [users[0], users[2]];
    const outsider = users[1];
    const g = await call('POST', '/groups', a.token, { name: `Council ${sfx}`, crest: { shield: 'heater', emblem: 'lion', primary: '#8B0000', secondary: '#D4AF37' } });
    expect(g.crest.emblem).toBe('lion');
    await call('POST', `/groups/${g.id}/join`, b.token, {});
    await call('POST', `/groups/${g.id}/messages`, a.token, { body: 'We take the north bank at dawn' });
    await call('POST', `/groups/${g.id}/messages`, a.token, { body: 'Meet here', rally: { lat: SPOT.lat, lng: SPOT.lng, label: 'Garden gate' } });
    const unread = await call('GET', '/me/chat-unread', b.token);
    expect(unread.unread).toBeGreaterThanOrEqual(2);
    const msgs = await call('GET', `/groups/${g.id}/messages`, b.token);
    expect(msgs.map((m: any) => m.kind)).toEqual(['system', 'system', 'text', 'rally']);
    expect(msgs[3].payload.label).toBe('Garden gate');
    await expect(call('GET', `/groups/${g.id}/messages`, outsider.token)).rejects.toMatchObject({ status: 403 });
    await expect(call('DELETE', `/groups/${g.id}/messages/${msgs[2].id}`, b.token)).rejects.toMatchObject({ status: 403 });
    await call('DELETE', `/groups/${g.id}/messages/${msgs[2].id}`, a.token);
    const after = await call('GET', `/groups/${g.id}/messages`, b.token);
    expect(after[2].body).toBe('[message removed]');
  });
});

describe('5K, district, state and national rankings', () => {
  it('ranks the fastest 5 km and regional territory for the week', async () => {
    const runner = await register('runner');
    const s = await call('POST', '/sessions', runner.token, {});
    const start = Date.now() - 40 * 60_000;
    const pts = simulateTrack({ start: { lat: 18.50, lng: 73.86 }, legs: [{ bearing: 90, meters: 3000 }, { bearing: 0, meters: 3000 }], speedMps: 3.0, seed: 21, startTime: start });
    for (let i = 0; i < pts.length; i += 400) await call('POST', `/sessions/${s.id}/points`, runner.token, { points: pts.slice(i, i + 400) });
    const done = await call('POST', `/sessions/${s.id}/finish`, runner.token, { steps: 6000 });
    expect(done.status).toBe('verified');
    const me = await call('GET', '/me', runner.token);
    expect(me.region).toMatchObject({ district: 'Pune', state: 'Maharashtra' });

    const fiveK = await call('GET', '/rankings?board=5k&period=week&scope=district', runner.token);
    expect(fiveK.region.name).toBe('Pune');
    expect(fiveK.me.value).toBeGreaterThan(1500);
    expect(fiveK.me.value).toBeLessThan(1800);

    const district = await call('GET', '/rankings?board=district&period=month&metric=territory', runner.token);
    expect(district.rows.some((r: any) => r.id === runner.id)).toBe(true);
    const states = await call('GET', '/rankings?board=state&view=regions&period=week', runner.token);
    expect(states.rows[0].name).toBe('Maharashtra');
    const national = await call('GET', '/rankings?board=national&metric=distance', runner.token);
    expect(national.me.rank).toBeGreaterThanOrEqual(1);
  });
});
