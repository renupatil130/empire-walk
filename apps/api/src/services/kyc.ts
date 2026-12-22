import crypto from 'node:crypto';
import { config } from '../config';

/**
 * PAN is encrypted at rest (AES-256-GCM). Set KYC_ENCRYPTION_KEY to 32 random bytes (hex or base64).
 * In development only, a key is derived from JWT_SECRET so the app runs without extra setup.
 */
function key(): Buffer {
  const raw = process.env.KYC_ENCRYPTION_KEY;
  if (raw) {
    const k = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (k.length === 32) return k;
    // Any other high-entropy secret (e.g. a hosting provider's generated value) is stretched to 32 bytes.
    if (raw.length < 32) throw new Error('KYC_ENCRYPTION_KEY must be 32 random bytes (hex/base64) or a random string of 32+ characters');
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (config.isProd) throw new Error('KYC_ENCRYPTION_KEY is required in production');
  return crypto.createHash('sha256').update(`kyc:${config.jwtSecret}`).digest();
}

export function encrypt(plain: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}

export function decrypt(blob: string) {
  const b = Buffer.from(blob, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

/** Keyed hash so duplicate PANs can be detected without storing them in the clear. */
export const panHash = (pan: string) => crypto.createHmac('sha256', key()).update(pan.toUpperCase()).digest('hex');

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

export const maskUpi = (u: string) => {
  const [h, d] = u.split('@');
  return `${h.slice(0, 2)}${'•'.repeat(Math.max(2, h.length - 2))}@${d}`;
};
