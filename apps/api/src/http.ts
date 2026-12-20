import type { FastifyReply, FastifyRequest } from 'fastify';
import { z, ZodTypeAny } from 'zod';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

export const bad = (msg: string) => new HttpError(400, msg, 'bad_request');
export const notFound = (msg = 'Not found') => new HttpError(404, msg, 'not_found');
export const forbidden = (msg = 'Forbidden') => new HttpError(403, msg, 'forbidden');
export const conflict = (msg: string) => new HttpError(409, msg, 'conflict');

export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw bad(`${first.path.join('.') || 'body'}: ${first.message}`);
  }
  return r.data;
}

export function userId(req: FastifyRequest): string {
  if (!req.user) throw new HttpError(401, 'Not signed in', 'unauthorized');
  return req.user.id;
}

export function errorHandler(err: any, _req: FastifyRequest, reply: FastifyReply) {
  if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
  if (err?.code === '23505') return reply.status(409).send({ error: 'conflict', message: 'Already exists' });
  if (err?.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: 'error', message: err.message });
  reply.log.error(err);
  return reply.status(500).send({ error: 'internal', message: 'Something went wrong' });
}

export const uuid = z.string().uuid();
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});
