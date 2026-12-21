import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../auth';
import { one, q, tx } from '../db';
import { bad, notFound, pageQuery, parse, uuid } from '../http';
import { emitTo } from '../realtime';
import { ensureDrops, spotsFromLandmarks } from '../services/coins';
import { notify } from '../services/notify';
import { createUpiPayout, payoutsConfigured } from '../services/payouts';
import { moveCoins } from '../services/wallet';

async function audit(adminId: string, action: string, target: string | null, details: unknown = {}) {
  await q(`INSERT INTO audit_log (admin_id, action, target, details) VALUES ($1, $2, $3, $4)`, [adminId, action, target, details]);
}

export async function adminEconomyRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req: FastifyRequest) => {
    requireAdmin(req);
  });

  app.get('/admin/economy', async () => {
    const coins = await one(`SELECT SUM(gold_coins)::bigint AS gold, SUM(silver_coins)::bigint AS silver, SUM(bronze_coins)::bigint AS bronze FROM users`);
    const rules = Object.fromEntries((await q(`SELECT key, value FROM territory_rules`)).map((r) => [r.key, Number(r.value)]));
    const issued = await q(
      `SELECT kind, reason, SUM(amount)::bigint AS amount FROM coin_ledger WHERE created_at > now() - interval '30 days' GROUP BY kind, reason ORDER BY kind, reason`);
    const red = await one(
      `SELECT COUNT(*) FILTER (WHERE type = 'cash' AND status = 'pending')::int AS cash_pending,
              COALESCE(SUM(value_paise) FILTER (WHERE type = 'cash' AND status IN ('pending', 'approved', 'processing')), 0)::bigint AS cash_owed_paise,
              COALESCE(SUM(value_paise - withheld_paise) FILTER (WHERE type = 'cash' AND status = 'paid' AND updated_at > now() - interval '30 days'), 0)::bigint AS cash_paid_30d_paise,
              COUNT(*) FILTER (WHERE type = 'offer' AND created_at > now() - interval '30 days')::int AS offers_30d
         FROM redemptions`);
    const kyc = await one(`SELECT COUNT(*) FILTER (WHERE status = 'pending')::int AS pending FROM kyc`);
    const spots = await one(`SELECT COUNT(*) FILTER (WHERE active)::int AS active, COUNT(*)::int AS total FROM coin_spots`);
    const ads = await one(`SELECT COUNT(*)::int AS n FROM ad_rewards WHERE status = 'rewarded' AND rewarded_at > now() - interval '1 day'`);
    return {
      circulating: { gold: Number(coins.gold ?? 0), silver: Number(coins.silver ?? 0), bronze: Number(coins.bronze ?? 0) },
      // What the platform would owe if every gold & silver coin were cashed out today.
      liabilityPaise: Number(coins.gold ?? 0) * rules.goldValuePaise + Number(coins.silver ?? 0) * rules.silverValuePaise,
      issued30d: issued, redemptions: red, kycPending: kyc.pending, spots, adsRewarded24h: ads.n,
      payoutProvider: payoutsConfigured() ? 'razorpayx' : 'manual',
    };
  });

  // ───────────── Coin spots ─────────────
  app.get('/admin/coin-spots', async (req) => {
    const b = parse(pageQuery.extend({ q: z.string().max(60).optional(), source: z.string().optional() }), req.query);
    return q(
      `SELECT s.id, s.name, s.kinds, s.radius_m, s.source, s.category, s.active, s.created_at, d.name AS district,
              ST_Y(s.location::geometry) AS lat, ST_X(s.location::geometry) AS lng,
              (SELECT COUNT(*) FROM coin_claims c JOIN coin_drops cd ON cd.id = c.drop_id WHERE cd.spot_id = s.id AND c.status = 'confirmed')::int AS collections
         FROM coin_spots s LEFT JOIN regions d ON d.id = s.district_id
        WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%') AND ($2::text IS NULL OR s.source = $2)
        ORDER BY s.created_at DESC LIMIT $3 OFFSET $4`, [b.q ?? null, b.source ?? null, b.limit, b.offset]);
  });

  app.post('/admin/coin-spots', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      name: z.string().trim().min(2).max(120), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
      radiusM: z.number().int().min(15).max(200).default(40), kinds: z.array(z.enum(['gold', 'silver'])).min(1).default(['gold', 'silver']),
      category: z.string().max(40).optional(),
    }), req.body);
    const blocked = await one(`SELECT name FROM restricted_zones WHERE ST_Intersects(geom, ST_SetSRID(ST_MakePoint($2, $1), 4326))`, [b.lat, b.lng]);
    if (blocked) throw bad(`That point is inside the restricted zone "${blocked.name}"`);
    const r = await one(
      `INSERT INTO coin_spots (name, location, radius_m, kinds, category, source, created_by, district_id)
       VALUES ($1, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, $4, $5, $6, 'admin', $7,
               (SELECT id FROM regions WHERE level = 'district' AND ST_Contains(geom, ST_SetSRID(ST_MakePoint($3, $2), 4326)) LIMIT 1))
       RETURNING id`, [b.name, b.lat, b.lng, b.radiusM, b.kinds, b.category ?? null, admin]);
    await ensureDrops([r.id]);
    await audit(admin, 'coin_spot.create', r.id, b);
    return r;
  });

  app.patch('/admin/coin-spots/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ active: z.boolean().optional(), kinds: z.array(z.enum(['gold', 'silver'])).min(1).optional(), radiusM: z.number().int().min(15).max(200).optional() }), req.body);
    await q(`UPDATE coin_spots SET active = COALESCE($2, active), kinds = COALESCE($3, kinds), radius_m = COALESCE($4, radius_m) WHERE id = $1`,
      [id, b.active ?? null, b.kinds ?? null, b.radiusM ?? null]);
    if (b.active === false) await q(`UPDATE coin_drops SET ends_at = now() WHERE spot_id = $1 AND ends_at > now()`, [id]);
    await audit(admin, 'coin_spot.update', id, b);
    return { ok: true };
  });

  app.post('/admin/coin-spots/from-landmarks', async (req) => {
    const admin = requireAdmin(req);
    const r = await spotsFromLandmarks();
    await audit(admin, 'coin_spot.from_landmarks', null, { added: r.length });
    return { added: r.length };
  });

  // ───────────── KYC ─────────────
  app.get('/admin/kyc', async (req) => {
    const b = parse(pageQuery.extend({ status: z.enum(['pending', 'verified', 'rejected']).default('pending') }), req.query);
    return q(
      `SELECT k.user_id, u.username, u.created_at AS joined, k.full_name, k.pan_last4, k.upi_id, k.status, k.note, k.updated_at,
              (SELECT COUNT(*) FROM activity_sessions s WHERE s.user_id = k.user_id AND s.status IN ('flagged', 'rejected'))::int AS suspicious_sessions
         FROM kyc k JOIN users u ON u.id = k.user_id WHERE k.status = $1 ORDER BY k.updated_at LIMIT $2 OFFSET $3`,
      [b.status, b.limit, b.offset]);
  });

  app.patch('/admin/kyc/:userId', async (req) => {
    const admin = requireAdmin(req);
    const { userId } = parse(z.object({ userId: uuid }), req.params);
    const b = parse(z.object({ status: z.enum(['verified', 'rejected']), note: z.string().max(300).optional() }), req.body);
    const r = await one(`UPDATE kyc SET status = $2, note = $3, reviewed_by = $4, updated_at = now() WHERE user_id = $1 RETURNING user_id`,
      [userId, b.status, b.note ?? null, admin]);
    if (!r) throw notFound();
    await notify(userId, 'kyc', b.status === 'verified' ? 'Identity verified' : 'Verification needs attention',
      b.status === 'verified' ? 'You can now cash out gold and silver coins.' : b.note ?? 'Please check your details and resubmit.');
    await audit(admin, `kyc.${b.status}`, userId, { note: b.note });
    return { ok: true };
  });

  // ───────────── Redemptions & payouts ─────────────
  app.get('/admin/redemptions', async (req) => {
    const b = parse(pageQuery.extend({ type: z.enum(['cash', 'offer']).optional(), status: z.string().max(20).optional() }), req.query);
    return q(
      `SELECT r.*, u.username, u.created_at AS joined, o.title, k.full_name,
              (SELECT COUNT(*) FROM activity_sessions s WHERE s.user_id = r.user_id AND s.status IN ('flagged', 'rejected') AND s.ended_at > now() - interval '30 days')::int AS suspicious_30d,
              (SELECT COALESCE(SUM(amount), 0) FROM coin_ledger l WHERE l.user_id = r.user_id AND l.kind IN ('gold', 'silver') AND l.amount > 0 AND l.created_at > now() - interval '7 days')::int AS coins_earned_7d
         FROM redemptions r JOIN users u ON u.id = r.user_id LEFT JOIN offers o ON o.id = r.offer_id LEFT JOIN kyc k ON k.user_id = r.user_id
        WHERE ($1::text IS NULL OR r.type = $1) AND ($2::text IS NULL OR r.status = $2)
        ORDER BY r.created_at DESC LIMIT $3 OFFSET $4`, [b.type ?? null, b.status ?? null, b.limit, b.offset]);
  });

  /**
   * approve  → send via RazorpayX if configured (status 'processing'), else 'approved' awaiting manual payment
   * mark_paid → manual payout done; record the UPI reference (UTR)
   * reject   → return the coins to the player
   */
  app.post('/admin/redemptions/:id/:action', async (req) => {
    const admin = requireAdmin(req);
    const { id, action } = parse(z.object({ id: uuid, action: z.enum(['approve', 'mark_paid', 'reject']) }), req.params);
    const b = parse(z.object({ note: z.string().max(300).optional(), reference: z.string().max(80).optional() }), req.body ?? {});
    const result = await tx(async (c) => {
      const r = await one(`SELECT r.*, k.full_name FROM redemptions r LEFT JOIN kyc k ON k.user_id = r.user_id WHERE r.id = $1 AND r.type = 'cash' FOR UPDATE OF r`, [id], c);
      if (!r) throw notFound();
      const net = r.value_paise - r.withheld_paise;
      if (action === 'approve') {
        if (r.status !== 'pending') throw bad('Only pending cash-outs can be approved');
        if (payoutsConfigured()) {
          const p = await createUpiPayout({ redemptionId: r.id, userId: r.user_id, name: r.full_name, upi: r.upi_id, amountPaise: net });
          await q(`UPDATE redemptions SET status = 'processing', payout_ref = $2, admin_id = $3, note = $4, updated_at = now() WHERE id = $1`, [id, p.id, admin, b.note ?? null], c);
          return { status: 'processing', payoutId: p.id };
        }
        await q(`UPDATE redemptions SET status = 'approved', admin_id = $2, note = $3, updated_at = now() WHERE id = $1`, [id, admin, b.note ?? null], c);
        return { status: 'approved' };
      }
      if (action === 'mark_paid') {
        if (!['approved', 'processing'].includes(r.status)) throw bad('Approve the cash-out first');
        if (!b.reference) throw bad('Enter the UPI transaction reference (UTR)');
        await q(`UPDATE redemptions SET status = 'paid', payout_ref = $2, admin_id = $3, updated_at = now() WHERE id = $1`, [id, b.reference, admin], c);
        await notify(r.user_id, 'cashout_paid', '💰 Cash-out paid', `₹${(net / 100).toFixed(2)} sent to your UPI (ref ${b.reference})`, { redemptionId: id }, c);
        return { status: 'paid' };
      }
      if (!['pending', 'approved'].includes(r.status)) throw bad('This cash-out can no longer be rejected');
      await q(`UPDATE redemptions SET status = 'rejected', admin_id = $2, note = $3, updated_at = now() WHERE id = $1`, [id, admin, b.note ?? null], c);
      if (r.gold) await moveCoins(c, r.user_id, 'gold', r.gold, 'refund', { type: 'redemption', id });
      if (r.silver) await moveCoins(c, r.user_id, 'silver', r.silver, 'refund', { type: 'redemption', id });
      await notify(r.user_id, 'cashout_rejected', 'Cash-out not approved', `${b.note ?? 'Your request was declined.'} Your coins have been returned.`, { redemptionId: id }, c);
      return { status: 'rejected' };
    });
    await audit(admin, `redemption.${action}`, id, b);
    return result;
  });

  /** Partner-facing check: look up a coupon code and optionally mark it used. */
  app.post('/admin/coupons/verify', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({ code: z.string().trim().toUpperCase().min(4).max(60), markUsed: z.boolean().default(false) }), req.body);
    const r = await one(
      `SELECT r.id, r.status, r.created_at, u.username, o.title, o.discount_pct, p.name AS partner
         FROM redemptions r JOIN users u ON u.id = r.user_id LEFT JOIN offers o ON o.id = r.offer_id LEFT JOIN partners p ON p.id = o.partner_id
        WHERE r.coupon_code = $1`, [b.code]);
    if (!r) throw notFound('No such coupon');
    if (b.markUsed) {
      if (r.status !== 'issued') throw bad(`Coupon already ${r.status}`);
      await q(`UPDATE redemptions SET status = 'used', updated_at = now() WHERE id = $1`, [r.id]);
      await audit(admin, 'coupon.used', r.id, { code: b.code });
      r.status = 'used';
    }
    return r;
  });

  // ───────────── Partners & offers ─────────────
  app.get('/admin/partners', async () =>
    q(`SELECT p.*, ST_Y(p.location::geometry) AS lat, ST_X(p.location::geometry) AS lng, d.name AS district,
              (SELECT COUNT(*) FROM offers o WHERE o.partner_id = p.id AND o.active)::int AS offers
         FROM partners p LEFT JOIN regions d ON d.id = p.district_id ORDER BY p.created_at DESC`));

  app.post('/admin/partners', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      name: z.string().trim().min(2).max(120), category: z.string().max(40).default('shop'), address: z.string().max(300).optional(),
      lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), contact: z.string().max(120).optional(),
      sponsorSpot: z.boolean().default(false),
    }), req.body);
    const hasLoc = b.lat != null && b.lng != null;
    const p = await one(
      `INSERT INTO partners (name, category, address, location, contact, district_id)
       VALUES ($1, $2, $3, CASE WHEN $4 THEN ST_SetSRID(ST_MakePoint($6, $5), 4326)::geography END, $7,
               CASE WHEN $4 THEN (SELECT id FROM regions WHERE level = 'district' AND ST_Contains(geom, ST_SetSRID(ST_MakePoint($6, $5), 4326)) LIMIT 1) END)
       RETURNING id`, [b.name, b.category, b.address ?? null, hasLoc, b.lat ?? 0, b.lng ?? 0, b.contact ?? null]);
    if (b.sponsorSpot && hasLoc) {
      await q(`INSERT INTO coin_spots (name, location, radius_m, source, source_ref, category, created_by)
               VALUES ($1, ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography, 30, 'partner', 'partner:' || $4, 'partner', $5)`,
        [b.name, b.lat, b.lng, p.id, admin]);
    }
    await audit(admin, 'partner.create', p.id, b);
    return p;
  });

  app.get('/admin/offers', async () =>
    q(`SELECT o.*, p.name AS partner,
              (SELECT COUNT(*) FROM redemptions r WHERE r.offer_id = o.id)::int AS redeemed,
              (SELECT COUNT(*) FROM coupon_codes c WHERE c.offer_id = o.id AND c.assigned_to IS NULL)::int AS codes_left
         FROM offers o LEFT JOIN partners p ON p.id = o.partner_id ORDER BY o.created_at DESC`));

  app.post('/admin/offers', async (req) => {
    const admin = requireAdmin(req);
    const b = parse(z.object({
      partnerId: uuid.optional(), kind: z.enum(['shop_offer', 'gift_coupon']), title: z.string().trim().min(3).max(120),
      description: z.string().max(500).optional(), coinKind: z.enum(['gold', 'silver', 'bronze']), coinCost: z.number().int().positive(),
      discountPct: z.number().int().min(1).max(100).optional(), valuePaise: z.number().int().positive().optional(),
      stock: z.number().int().min(0).optional(), perUserLimit: z.number().int().min(1).max(100).default(1),
      endsAt: z.string().datetime().optional(), codes: z.array(z.string().trim().min(4).max(60)).max(5000).optional(),
    }), req.body);
    if (b.coinKind === 'bronze' && (b.kind !== 'shop_offer' || !b.discountPct || b.discountPct > 25)) {
      throw bad('Bronze coins come from ads, so (per Google AdMob policy) they can only buy shop discounts of up to 25% — never gift cards or cash');
    }
    if (b.kind === 'gift_coupon' && !b.codes?.length) throw bad('Upload the gift coupon codes for this offer');
    const o = await tx(async (c) => {
      const o = await one(
        `INSERT INTO offers (partner_id, kind, title, description, coin_kind, coin_cost, discount_pct, value_paise, stock, per_user_limit, ends_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [b.partnerId ?? null, b.kind, b.title, b.description ?? null, b.coinKind, b.coinCost, b.discountPct ?? null,
          b.valuePaise ?? null, b.stock ?? null, b.perUserLimit, b.endsAt ?? null], c);
      if (b.codes?.length) {
        await q(`INSERT INTO coupon_codes (offer_id, code) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, [o.id, b.codes], c);
      }
      return o;
    });
    await audit(admin, 'offer.create', o.id, { ...b, codes: b.codes?.length });
    return o;
  });

  app.patch('/admin/offers/:id', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const b = parse(z.object({ active: z.boolean().optional(), codes: z.array(z.string().trim().min(4).max(60)).max(5000).optional() }), req.body);
    if (b.active != null) await q(`UPDATE offers SET active = $2 WHERE id = $1`, [id, b.active]);
    if (b.codes?.length) await q(`INSERT INTO coupon_codes (offer_id, code) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, [id, b.codes]);
    await audit(admin, 'offer.update', id, { active: b.active, codes: b.codes?.length });
    return { ok: true };
  });

  // ───────────── Chat moderation ─────────────
  app.get('/admin/chat/reported', async () =>
    q(`SELECT r.id AS report_id, r.reason, r.details, r.status, r.created_at, m.id AS message_id, m.body, m.hidden_at, m.group_id,
              g.name AS group_name, au.username AS author, ru.username AS reporter
         FROM reports r JOIN group_messages m ON m.id = r.target_message_id JOIN groups g ON g.id = m.group_id
         LEFT JOIN users au ON au.id = m.user_id LEFT JOIN users ru ON ru.id = r.reporter_id
        ORDER BY r.created_at DESC LIMIT 100`));

  app.post('/admin/chat/messages/:id/hide', async (req) => {
    const admin = requireAdmin(req);
    const { id } = parse(z.object({ id: uuid }), req.params);
    const m = await one(`UPDATE group_messages SET hidden_at = now() WHERE id = $1 RETURNING group_id`, [id]);
    if (!m) throw notFound();
    await q(`UPDATE reports SET status = 'resolved', resolved_by = $2, resolution = 'Message removed', updated_at = now() WHERE target_message_id = $1`, [id, admin]);
    emitTo(`group:${m.group_id}`, 'chat:deleted', { groupId: m.group_id, id });
    await audit(admin, 'chat.hide', id);
    return { hidden: true };
  });
}
