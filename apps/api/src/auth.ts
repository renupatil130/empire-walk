import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { config } from './config';
import { one, q } from './db';
import { forbidden, HttpError } from './http';

export interface AuthUser {
  id: string;
  role: 'user' | 'admin';
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export function signAccessToken(u: AuthUser): string {
  return jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: config.accessTokenTtl as any });
}

export function verifyAccessToken(token: string): AuthUser | null {
  try {
    const p = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    return { id: String(p.sub), role: p.role === 'admin' ? 'admin' : 'user' };
  } catch {
    return null;
  }
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export async function issueTokens(u: AuthUser) {
  const refresh = crypto.randomBytes(48).toString('base64url');
  await q(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`,
    [u.id, sha256(refresh), String(config.refreshTokenDays)],
  );
  return { accessToken: signAccessToken(u), refreshToken: refresh };
}

/** Rotate a refresh token: the old one is revoked, a new pair is issued. */
export async function rotateRefreshToken(refresh: string) {
  const row = await one<{ id: string; user_id: string; role: 'user' | 'admin'; banned_at: Date | null }>(
    `UPDATE refresh_tokens rt SET revoked_at = now()
       FROM users u
      WHERE rt.token_hash = $1 AND rt.revoked_at IS NULL AND rt.expires_at > now() AND u.id = rt.user_id
      RETURNING rt.id, rt.user_id, u.role, u.banned_at`,
    [sha256(refresh)],
  );
  if (!row) throw new HttpError(401, 'Session expired, please sign in again', 'unauthorized');
  if (row.banned_at) throw forbidden('This account has been suspended');
  return issueTokens({ id: row.user_id, role: row.role });
}

export async function revokeRefreshToken(refresh: string) {
  await q(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [sha256(refresh)]);
}

export function hashOtp(phone: string, code: string) {
  return sha256(`${phone}:${code}:${config.jwtSecret}`);
}

/** Attaches req.user when a valid bearer token is present; rejects banned users. */
export function registerAuth(app: FastifyInstance) {
  app.decorateRequest('user', undefined);
  app.addHook('onRequest', async (req) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return;
    const u = verifyAccessToken(h.slice(7));
    if (!u) throw new HttpError(401, 'Invalid or expired token', 'unauthorized');
    const row = await one<{ role: 'user' | 'admin'; banned_at: Date | null }>(
      `SELECT role, banned_at FROM users WHERE id = $1`,
      [u.id],
    );
    if (!row) throw new HttpError(401, 'Account not found', 'unauthorized');
    if (row.banned_at) throw forbidden('This account has been suspended');
    req.user = { id: u.id, role: row.role };
  });
}

export function requireAdmin(req: FastifyRequest) {
  if (!req.user) throw new HttpError(401, 'Not signed in', 'unauthorized');
  if (req.user.role !== 'admin') throw forbidden('Admins only');
  return req.user.id;
}
