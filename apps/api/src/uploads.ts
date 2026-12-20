import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { FastifyRequest } from 'fastify';
import { config } from './config';
import { bad } from './http';

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Save one uploaded image to local disk. Swap for S3/GCS in production by changing this function. */
export async function saveImage(req: FastifyRequest, folder: 'avatars' | 'logos'): Promise<string> {
  const file = await req.file({ limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  if (!file) throw bad('No file uploaded');
  const ext = TYPES[file.mimetype];
  if (!ext) throw bad('Only JPEG, PNG or WebP images are allowed');
  const buf = await file.toBuffer();
  // Check magic bytes rather than trusting the declared mimetype.
  const sig = buf.subarray(0, 12).toString('hex');
  const ok = sig.startsWith('ffd8ff') || sig.startsWith('89504e47') || (sig.startsWith('52494646') && sig.endsWith('57454250'));
  if (!ok) throw bad('File is not a valid image');
  const name = `${crypto.randomUUID()}.${ext}`;
  const dir = path.resolve(config.uploadDir, folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), buf);
  return `${config.publicUrl}/uploads/${folder}/${name}`;
}
