import crypto from 'node:crypto';
import { one, q, tx } from '../db';
import { bad, HttpError } from '../http';
import { istDayStart } from './coins';
import { notify } from './notify';
import { getRules } from './rules';
import { moveCoins } from './wallet';

/**
 * Bronze coins from Google AdMob rewarded ads, credited only through AdMob server-side
 * verification (SSV): Google calls our callback with an ECDSA-signed query string, which we verify
 * against Google's published keys. The app can't credit itself.
 *
 * Policy notes (AdMob "ad units that offer rewards"): rewards from ads must not be cash, crypto or
 * gift cards, so Bronze is spendable only inside Empire Walk (shop items, ≤25% partner discounts).
 * The app must show the reward before the ad and let players decline.
 */

const KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
type KeyMap = Map<string, string>; // keyId -> PEM
let keyCache: { at: number; keys: KeyMap } | null = null;

export type KeyProvider = () => Promise<KeyMap>;

export const googleKeys: KeyProvider = async () => {
  if (keyCache && Date.now() - keyCache.at < 12 * 3600_000) return keyCache.keys;
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new HttpError(503, 'Could not load AdMob verifier keys', 'unavailable');
  const json = (await res.json()) as { keys: { keyId: number; pem: string }[] };
  keyCache = { at: Date.now(), keys: new Map(json.keys.map((k) => [String(k.keyId), k.pem])) };
  return keyCache.keys;
};

/** Verify an AdMob SSV callback. `rawQuery` is the query string exactly as received (no leading '?'). */
export async function verifySsv(rawQuery: string, keys: KeyProvider = googleKeys) {
  const i = rawQuery.indexOf('&signature=');
  if (i < 0) throw bad('missing signature');
  const message = rawQuery.slice(0, i);
  const params = new URLSearchParams(rawQuery);
  const signature = params.get('signature');
  const keyId = params.get('key_id');
  if (!signature || !keyId) throw bad('missing signature');
  let pem = (await keys()).get(keyId);
  if (!pem && keys === googleKeys) {
    keyCache = null; // key rotation: refetch once
    pem = (await keys()).get(keyId);
  }
  if (!pem) throw bad('unknown key');
  const ok = crypto.verify('sha256', Buffer.from(message), pem, Buffer.from(signature, 'base64url'));
  if (!ok) throw new HttpError(403, 'bad signature', 'forbidden');
  return Object.fromEntries(params.entries());
}

async function adsToday(userId: string) {
  const [{ n }] = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM ad_rewards WHERE user_id = $1 AND status = 'rewarded' AND rewarded_at >= $2`,
    [userId, new Date(istDayStart(Date.now()))]);
  return n;
}

export async function startAd(userId: string) {
  const r = await getRules();
  const used = await adsToday(userId);
  if (used >= r.maxAdsPerDay) throw bad(`You've collected today's bronze. Come back tomorrow!`);
  const nonce = crypto.randomBytes(18).toString('base64url');
  await q(`INSERT INTO ad_rewards (user_id, nonce) VALUES ($1, $2)`, [userId, nonce]);
  return { nonce, amount: r.bronzePerAd, remainingToday: r.maxAdsPerDay - used };
}

/** Credit a verified reward. Idempotent on AdMob's transaction id. */
export async function creditAd(params: Record<string, string>) {
  const nonce = params.custom_data;
  const tid = params.transaction_id;
  if (!nonce || !tid) throw bad('missing custom_data or transaction_id');
  const r = await getRules();
  return tx(async (c) => {
    const ad = await one(`SELECT * FROM ad_rewards WHERE nonce = $1 FOR UPDATE`, [nonce], c);
    if (!ad) throw bad('unknown reward request');
    if (params.user_id && params.user_id !== ad.user_id) throw bad('user mismatch');
    if (ad.status === 'rewarded') return { credited: false, duplicate: true };
    if (new Date(ad.created_at).getTime() < Date.now() - 2 * 3600_000) {
      await q(`UPDATE ad_rewards SET status = 'expired' WHERE id = $1`, [ad.id], c);
      return { credited: false, expired: true };
    }
    const [{ n }] = await q<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM ad_rewards WHERE user_id = $1 AND status = 'rewarded' AND rewarded_at >= $2`,
      [ad.user_id, new Date(istDayStart(Date.now()))], c);
    const amount = n < r.maxAdsPerDay ? r.bronzePerAd : 0;
    await q(`UPDATE ad_rewards SET status = 'rewarded', amount = $2, transaction_id = $3, ad_unit = $4, rewarded_at = now() WHERE id = $1`,
      [ad.id, amount, tid, params.ad_unit ?? null], c);
    if (amount) {
      await moveCoins(c, ad.user_id, 'bronze', amount, 'ad_reward', { type: 'ad', id: ad.id });
      await notify(ad.user_id, 'bronze_earned', '🥉 Bronze earned', `+${amount} bronze coins added to your treasury`, {}, c);
    }
    return { credited: amount > 0, amount };
  });
}

export async function adStatus(userId: string, nonce: string) {
  const ad = await one(`SELECT status, amount FROM ad_rewards WHERE nonce = $1 AND user_id = $2`, [nonce, userId]);
  if (!ad) throw bad('unknown reward request');
  return ad;
}
