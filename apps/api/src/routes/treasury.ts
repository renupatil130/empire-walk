import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config';
import { one, q, tx } from '../db';
import { bad, conflict, forbidden, notFound, pageQuery, parse, userId, uuid } from '../http';
import { adStatus, creditAd, startAd, verifySsv } from '../services/ads';
import { claimDrop, goldWindow, istDayStart, nearbyCoins, silverWindow } from '../services/coins';
import { encrypt, maskUpi, PAN_RE, panHash, UPI_RE } from '../services/kyc';
import { notify } from '../services/notify';
import { verifyWebhook } from '../services/payouts';
import { getRules } from '../services/rules';
import { moveCoins } from '../services/wallet';

const coord = { lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) };

function couponCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n: number) => Array.from(crypto.randomBytes(n), (b) => alphabet[b % alphabet.length]).join('');
  return `EW-${pick(4)}-${pick(4)}`;
}

export async function treasuryRoutes(app: FastifyInstance) {
  // ───────────── Wallet ─────────────
  app.get('/me/wallet', async (req) => {
    const me = userId(req);
    const u = await one(`SELECT gold_coins, silver_coins, bronze_coins FROM users WHERE id = $1`, [me]);
    const r = await getRules();
    const ledger = await q(`SELECT kind, amount, balance, reason, created_at FROM coin_ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 40`, [me]);
    const pending = await q(`SELECT kind, SUM(amount)::int AS amount FROM coin_claims WHERE user_id = $1 AND status = 'pending' GROUP BY kind`, [me]);
    const g = goldWindow();
    const s = silverWindow();
    const [{ ads }] = await q<{ ads: number }>(
      `SELECT COUNT(*)::int AS ads FROM ad_rewards WHERE user_id = $1 AND status = 'rewarded' AND rewarded_at >= $2`, [me, new Date(istDayStart(Date.now()))]);
    const gold = Number(u.gold_coins);
    const silver = Number(u.silver_coins);
    return {
      gold, silver, bronze: Number(u.bronze_coins),
      pending: Object.fromEntries(pending.map((p) => [p.kind, p.amount])),
      cashValuePaise: gold * r.goldValuePaise + silver * r.silverValuePaise,
      rates: { goldValuePaise: r.goldValuePaise, silverValuePaise: r.silverValuePaise, minCashoutPaise: r.minCashoutPaise, maxCashoutPerMonthPaise: r.maxCashoutPerMonthPaise, withholdingPercent: r.withholdingPercent },
      schedule: { goldLive: g.live, goldEndsAt: g.live ? g.end : null, nextGoldAt: g.next, silverEndsAt: s.end },
      ads: { perAd: r.bronzePerAd, maxPerDay: r.maxAdsPerDay, watchedToday: ads },
      ledger,
    };
  });

  // ───────────── Gold & silver coin spots ─────────────
  app.get('/coins/nearby', async (req) => {
    const b = parse(z.object({ ...coord, radius: z.coerce.number().int().min(200).max(10_000).default(3000) }), req.query);
    return nearbyCoins(userId(req), b.lat, b.lng, b.radius);
  });

  app.post('/coins/claim', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const b = parse(z.object({ dropId: uuid, sessionId: uuid }), req.body);
    return claimDrop(userId(req), b.dropId, b.sessionId);
  });

  // ───────────── Bronze from rewarded ads ─────────────
  app.post('/ads/bronze/start', async (req) => startAd(userId(req)));

  app.get('/ads/bronze/:nonce', async (req) => {
    const { nonce } = parse(z.object({ nonce: z.string().min(10).max(64) }), req.params);
    return adStatus(userId(req), nonce);
  });

  /** AdMob server-side verification callback (configure this URL in the AdMob ad unit). */
  app.get('/ads/admob/ssv', async (req, reply) => {
    const raw = req.raw.url?.split('?')[1] ?? '';
    const params = await verifySsv(raw);
    if (!params.custom_data) return reply.status(200).send({ ok: true, verificationPing: true }); // AdMob's "verify URL" test
    return creditAd(params);
  });

  if (!config.isProd && process.env.ADS_DEV_MODE === 'true') {
    // Development only: simulate the AdMob callback so the flow works without an AdMob account.
    app.post('/ads/bronze/:nonce/dev-complete', async (req) => {
      const { nonce } = parse(z.object({ nonce: z.string() }), req.params);
      const ad = await one(`SELECT user_id FROM ad_rewards WHERE nonce = $1`, [nonce]);
      if (!ad || ad.user_id !== userId(req)) throw notFound();
      return creditAd({ custom_data: nonce, transaction_id: `dev-${nonce}`, user_id: ad.user_id });
    });
  }

  // ───────────── KYC (required for cash-outs) ─────────────
  app.get('/me/kyc', async (req) => {
    const k = await one(`SELECT full_name, pan_last4, upi_id, status, note, updated_at FROM kyc WHERE user_id = $1`, [userId(req)]);
    return k ? { fullName: k.full_name, panLast4: k.pan_last4, upi: maskUpi(k.upi_id), status: k.status, note: k.note, updatedAt: k.updated_at } : null;
  });

  app.put('/me/kyc', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({
      fullName: z.string().trim().min(3).max(100),
      pan: z.string().trim().toUpperCase().regex(PAN_RE, 'Enter a valid PAN, e.g. ABCDE1234F'),
      upiId: z.string().trim().regex(UPI_RE, 'Enter a valid UPI ID, e.g. name@okbank'),
      consent: z.literal(true),
    }), req.body);
    const me = userId(req);
    const hash = panHash(b.pan);
    const dupe = await one(`SELECT 1 FROM kyc WHERE (pan_hash = $1 OR upi_id = $2) AND user_id <> $3`, [hash, b.upiId, me]);
    if (dupe) throw conflict('This PAN or UPI ID is already linked to another account');
    await q(
      `INSERT INTO kyc (user_id, full_name, pan_enc, pan_hash, pan_last4, upi_id) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (user_id) DO UPDATE SET full_name = EXCLUDED.full_name, pan_enc = EXCLUDED.pan_enc, pan_hash = EXCLUDED.pan_hash,
         pan_last4 = EXCLUDED.pan_last4, upi_id = EXCLUDED.upi_id, status = 'pending', note = NULL, updated_at = now()`,
      [me, b.fullName, encrypt(b.pan), hash, b.pan.slice(-4), b.upiId]);
    return { status: 'pending' };
  });

  // ───────────── Cash-out (gold + silver → UPI) ─────────────
  app.post('/redemptions/cash', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (req) => {
    const b = parse(z.object({ gold: z.number().int().min(0), silver: z.number().int().min(0) }), req.body);
    const me = userId(req);
    if (b.gold + b.silver === 0) throw bad('Choose how many coins to cash out');
    const r = await getRules();
    return tx(async (c) => {
      const u = await one(`SELECT created_at FROM users WHERE id = $1 FOR UPDATE`, [me], c);
      const k = await one(`SELECT full_name, upi_id, status FROM kyc WHERE user_id = $1`, [me], c);
      if (!k || k.status !== 'verified') throw forbidden('Complete identity verification before cashing out');
      if (Date.now() - new Date(u.created_at).getTime() < r.cashoutMinAccountDays * 86_400_000) {
        throw forbidden(`Cash-outs unlock after ${r.cashoutMinAccountDays} days of play`);
      }
      const value = b.gold * r.goldValuePaise + b.silver * r.silverValuePaise;
      if (value < r.minCashoutPaise) throw bad(`Minimum cash-out is ₹${(r.minCashoutPaise / 100).toFixed(0)}`);
      const [{ month }] = await q<{ month: number }>(
        `SELECT COALESCE(SUM(value_paise), 0)::int AS month FROM redemptions
          WHERE user_id = $1 AND type = 'cash' AND status NOT IN ('rejected', 'failed') AND created_at >= date_trunc('month', now())`, [me], c);
      if (month + value > r.maxCashoutPerMonthPaise) throw bad(`Monthly cash-out limit is ₹${(r.maxCashoutPerMonthPaise / 100).toFixed(0)}`);
      const withheld = Math.round((value * r.withholdingPercent) / 100);
      const red = await one(
        `INSERT INTO redemptions (user_id, type, gold, silver, value_paise, withheld_paise, status, upi_id)
         VALUES ($1, 'cash', $2, $3, $4, $5, 'pending', $6) RETURNING id, status, value_paise, withheld_paise, created_at`,
        [me, b.gold, b.silver, value, withheld, k.upi_id], c);
      if (b.gold) await moveCoins(c, me, 'gold', -b.gold, 'redemption', { type: 'redemption', id: red.id });
      if (b.silver) await moveCoins(c, me, 'silver', -b.silver, 'redemption', { type: 'redemption', id: red.id });
      return { ...red, upi: maskUpi(k.upi_id) };
    });
  });

  // ───────────── Shop offers & gift coupons ─────────────
  app.get('/offers', async (req) => {
    const b = parse(z.object({ lat: coord.lat.optional(), lng: coord.lng.optional() }), req.query);
    const me = userId(req);
    const hasLoc = b.lat != null && b.lng != null;
    return q(
      `SELECT o.id, o.kind, o.title, o.description, o.coin_kind, o.coin_cost, o.discount_pct, o.value_paise, o.image_url, o.ends_at,
              o.per_user_limit, p.name AS partner, p.category, p.address,
              CASE WHEN $2::float8 IS NOT NULL AND p.location IS NOT NULL
                   THEN ST_Distance(p.location, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography) END AS distance_m,
              CASE WHEN o.kind = 'gift_coupon' THEN (SELECT COUNT(*) FROM coupon_codes cc WHERE cc.offer_id = o.id AND cc.assigned_to IS NULL)
                   ELSE o.stock END AS available,
              (SELECT COUNT(*) FROM redemptions r WHERE r.offer_id = o.id AND r.user_id = $1)::int AS redeemed_by_me
         FROM offers o LEFT JOIN partners p ON p.id = o.partner_id
        WHERE o.active AND (o.starts_at IS NULL OR o.starts_at <= now()) AND (o.ends_at IS NULL OR o.ends_at > now())
          AND (p.id IS NULL OR p.active)
          AND (NOT $4 OR p.location IS NULL OR ST_DWithin(p.location, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, 25000))
        ORDER BY o.kind, distance_m NULLS LAST, o.coin_cost
        LIMIT 100`,
      [me, hasLoc ? b.lat : null, hasLoc ? b.lng : null, hasLoc]);
  });

  app.post('/offers/:id/redeem', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req) => {
    const { id } = parse(z.object({ id: uuid }), req.params);
    const me = userId(req);
    return tx(async (c) => {
      const o = await one(`SELECT * FROM offers WHERE id = $1 FOR UPDATE`, [id], c);
      const now = Date.now();
      if (!o || !o.active || (o.starts_at && new Date(o.starts_at).getTime() > now) || (o.ends_at && new Date(o.ends_at).getTime() <= now)) {
        throw notFound('This offer is no longer available');
      }
      // Defence in depth for the AdMob rule (also a DB constraint).
      if (o.coin_kind === 'bronze' && (o.kind !== 'shop_offer' || !o.discount_pct || o.discount_pct > 25)) throw bad('Offer not available for bronze');
      const [{ n }] = await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM redemptions WHERE offer_id = $1 AND user_id = $2`, [id, me], c);
      if (n >= o.per_user_limit) throw conflict('You already redeemed this offer');
      let code: string;
      if (o.kind === 'gift_coupon') {
        const cc = await one(
          `UPDATE coupon_codes SET assigned_to = $2, assigned_at = now()
            WHERE id = (SELECT id FROM coupon_codes WHERE offer_id = $1 AND assigned_to IS NULL LIMIT 1 FOR UPDATE SKIP LOCKED)
            RETURNING code`, [id, me], c);
        if (!cc) throw conflict('Sold out — check back soon');
        code = cc.code;
      } else {
        if (o.stock != null) {
          if (o.stock <= 0) throw conflict('Sold out — check back soon');
          await q(`UPDATE offers SET stock = stock - 1 WHERE id = $1`, [id], c);
        }
        code = couponCode();
      }
      const red = await one(
        `INSERT INTO redemptions (user_id, type, offer_id, ${o.coin_kind}, value_paise, status, coupon_code)
         VALUES ($1, 'offer', $2, $3, $4, 'issued', $5) RETURNING id, coupon_code, status, created_at`,
        [me, id, o.coin_cost, o.value_paise ?? 0, code], c);
      await moveCoins(c, me, o.coin_kind, -o.coin_cost, 'redemption', { type: 'redemption', id: red.id });
      return { ...red, title: o.title };
    });
  });

  app.get('/redemptions', async (req) => {
    const p = parse(pageQuery, req.query);
    return q(
      `SELECT r.id, r.type, r.gold, r.silver, r.bronze, r.value_paise, r.withheld_paise, r.status, r.coupon_code, r.payout_ref, r.note,
              r.created_at, r.updated_at, o.title, o.kind AS offer_kind, p.name AS partner
         FROM redemptions r LEFT JOIN offers o ON o.id = r.offer_id LEFT JOIN partners p ON p.id = o.partner_id
        WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`, [userId(req), p.limit, p.offset]);
  });

  // ───────────── RazorpayX payout webhook ─────────────
  await app.register(async (scope) => {
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
    scope.post('/payouts/razorpay/webhook', async (req, reply) => {
      const raw = req.body as string;
      if (!verifyWebhook(raw, req.headers['x-razorpay-signature'] as string | undefined)) return reply.status(401).send({ ok: false });
      const evt = JSON.parse(raw);
      const p = evt?.payload?.payout?.entity;
      const redemptionId = p?.reference_id;
      if (!redemptionId || !/^[0-9a-f-]{36}$/.test(redemptionId)) return { ok: true };
      await tx(async (c) => {
        const r = await one(`SELECT * FROM redemptions WHERE id = $1 AND type = 'cash' FOR UPDATE`, [redemptionId], c);
        if (!r || ['paid', 'failed', 'rejected'].includes(r.status)) return;
        if (evt.event === 'payout.processed') {
          await q(`UPDATE redemptions SET status = 'paid', payout_ref = COALESCE($2, payout_ref), updated_at = now() WHERE id = $1`, [r.id, p.utr ?? p.id], c);
          await notify(r.user_id, 'cashout_paid', '💰 Cash-out paid', `₹${((r.value_paise - r.withheld_paise) / 100).toFixed(2)} sent to your UPI`, { redemptionId: r.id }, c);
        } else if (['payout.failed', 'payout.reversed', 'payout.rejected'].includes(evt.event)) {
          await q(`UPDATE redemptions SET status = 'failed', note = $2, updated_at = now() WHERE id = $1`, [r.id, p.failure_reason ?? evt.event], c);
          if (r.gold) await moveCoins(c, r.user_id, 'gold', r.gold, 'refund', { type: 'redemption', id: r.id });
          if (r.silver) await moveCoins(c, r.user_id, 'silver', r.silver, 'refund', { type: 'redemption', id: r.id });
          await notify(r.user_id, 'cashout_failed', 'Cash-out failed', 'Your coins were returned. Check your UPI ID and try again.', { redemptionId: r.id }, c);
        }
      });
      return { ok: true };
    });
  });
}
