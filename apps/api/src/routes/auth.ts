import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { EMPIRE_COLORS } from '@empire/shared';
import { hashOtp, issueTokens, revokeRefreshToken, rotateRefreshToken } from '../auth';
import { config } from '../config';
import { one, q } from '../db';
import { bad, forbidden, HttpError, parse } from '../http';

const username = z.string().regex(/^[A-Za-z0-9_]{3,24}$/, '3–24 letters, numbers or underscores');
const empireName = z.string().trim().min(3).max(40);
const phone = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +919876543210');
const profile = z.object({ username: username.optional(), empireName: empireName.optional() });

const google = new OAuth2Client();

async function createUser(fields: { email?: string; phone?: string; googleSub?: string; passwordHash?: string; avatarUrl?: string },
  username: string, empireName: string) {
  const color = EMPIRE_COLORS[crypto.randomInt(EMPIRE_COLORS.length)];
  const taken = await one(`SELECT 1 FROM users WHERE username = $1`, [username]);
  if (taken) throw new HttpError(409, 'That username is taken', 'username_taken');
  return one<{ id: string; role: 'user' | 'admin' }>(
    `INSERT INTO users (email, phone, google_sub, password_hash, avatar_url, username, empire_name, color)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, role`,
    [fields.email ?? null, fields.phone ?? null, fields.googleSub ?? null, fields.passwordHash ?? null,
      fields.avatarUrl ?? null, username, empireName, color],
  ) as Promise<{ id: string; role: 'user' | 'admin' }>;
}

function assertNotBanned(u: { banned_at: Date | null }) {
  if (u.banned_at) throw forbidden('This account has been suspended');
}

async function sendSms(to: string, body: string, log: FastifyInstance['log']) {
  if (config.smsProvider === 'disabled') throw new HttpError(503, 'Phone sign-in is not available yet. Use email instead.', 'sms_disabled');
  if (config.smsProvider === 'console') {
    log.warn({ to }, `[DEV SMS] ${body}`);
    return;
  }
  const { sid, token, from } = config.twilio;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  if (!res.ok) throw new HttpError(502, 'Could not send SMS right now', 'sms_failed');
}

export async function authRoutes(app: FastifyInstance) {
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.post('/auth/register', strict, async (req) => {
    const b = parse(z.object({ email: z.string().email(), password: z.string().min(8).max(128), username, empireName }), req.body);
    if (await one(`SELECT 1 FROM users WHERE email = $1`, [b.email])) throw new HttpError(409, 'Email already registered', 'email_taken');
    const u = await createUser({ email: b.email, passwordHash: await bcrypt.hash(b.password, 11) }, b.username, b.empireName);
    return { userId: u.id, ...(await issueTokens(u)) };
  });

  app.post('/auth/login', strict, async (req) => {
    const b = parse(z.object({ email: z.string().email(), password: z.string() }), req.body);
    const u = await one(`SELECT id, role, password_hash, banned_at FROM users WHERE email = $1`, [b.email]);
    if (!u?.password_hash || !(await bcrypt.compare(b.password, u.password_hash))) throw new HttpError(401, 'Wrong email or password', 'invalid_credentials');
    assertNotBanned(u);
    return { userId: u.id, ...(await issueTokens(u)) };
  });

  app.post('/auth/otp/request', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async (req) => {
    const b = parse(z.object({ phone }), req.body);
    const code = String(crypto.randomInt(100000, 1000000));
    await q(
      `INSERT INTO otp_codes (phone, code_hash, expires_at, attempts) VALUES ($1, $2, now() + interval '10 minutes', 0)
       ON CONFLICT (phone) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0`,
      [b.phone, hashOtp(b.phone, code)]);
    await sendSms(b.phone, `Your Empire Walk code is ${code}. It expires in 10 minutes.`, app.log);
    return { sent: true };
  });

  app.post('/auth/otp/verify', strict, async (req) => {
    const b = parse(z.object({ phone, code: z.string().regex(/^\d{6}$/) }).merge(profile), req.body);
    const row = await one(`UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1 RETURNING code_hash, expires_at, attempts`, [b.phone]);
    if (!row || row.expires_at < new Date() || row.attempts > 5) throw bad('Code expired, request a new one');
    const expected = Buffer.from(row.code_hash);
    const got = Buffer.from(hashOtp(b.phone, b.code));
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) throw bad('Incorrect code');
    let u = await one(`SELECT id, role, banned_at FROM users WHERE phone = $1`, [b.phone]);
    if (!u) {
      if (!b.username || !b.empireName) return { needsProfile: true };
      u = await createUser({ phone: b.phone }, b.username, b.empireName);
    }
    assertNotBanned(u);
    await q(`DELETE FROM otp_codes WHERE phone = $1`, [b.phone]);
    return { userId: u.id, ...(await issueTokens(u)) };
  });

  app.post('/auth/google', strict, async (req) => {
    const b = parse(z.object({ idToken: z.string().min(20) }).merge(profile), req.body);
    if (!config.googleClientIds.length) throw new HttpError(501, 'Google sign-in is not configured', 'not_configured');
    const ticket = await google.verifyIdToken({ idToken: b.idToken, audience: config.googleClientIds }).catch(() => null);
    const p = ticket?.getPayload();
    if (!p?.sub) throw new HttpError(401, 'Google sign-in failed', 'invalid_credentials');
    let u = await one(`SELECT id, role, banned_at FROM users WHERE google_sub = $1`, [p.sub]);
    if (!u && p.email && p.email_verified) {
      // Link to an existing email account.
      u = await one(`UPDATE users SET google_sub = $1 WHERE email = $2 AND google_sub IS NULL RETURNING id, role, banned_at`, [p.sub, p.email]);
    }
    if (!u) {
      if (!b.username || !b.empireName) return { needsProfile: true, suggestedName: p.given_name ?? null };
      u = await createUser({ googleSub: p.sub, email: p.email_verified ? p.email : undefined, avatarUrl: p.picture }, b.username, b.empireName);
    }
    assertNotBanned(u);
    return { userId: u.id, ...(await issueTokens(u)) };
  });

  app.post('/auth/refresh', async (req) => {
    const b = parse(z.object({ refreshToken: z.string().min(20) }), req.body);
    return rotateRefreshToken(b.refreshToken);
  });

  app.post('/auth/logout', async (req) => {
    const b = parse(z.object({ refreshToken: z.string() }), req.body);
    await revokeRefreshToken(b.refreshToken);
    return { ok: true };
  });

  app.get('/auth/username-available', async (req) => {
    const { username: name } = parse(z.object({ username }), req.query);
    return { available: !(await one(`SELECT 1 FROM users WHERE username = $1`, [name])) };
  });
}
