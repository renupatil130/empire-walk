import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { ServerToClientEvents } from '@empire/shared';
import { verifyAccessToken } from './auth';
import { one } from './db';

let io: Server<Record<string, never>, ServerToClientEvents> | null = null;

/**
 * Rooms:
 *  - user:<id>       personal notifications
 *  - group:<id>      live group activity
 *  - city:<id>       territory changes in a city (for the live map)
 */
export function attachRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: '*' } });
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    const u = token ? verifyAccessToken(token) : null;
    if (!u) return next(new Error('unauthorized'));
    socket.data.userId = u.id;
    next();
  });
  io.on('connection', async (socket) => {
    const userId = socket.data.userId as string;
    socket.join(`user:${userId}`);
    const u = await one<{ group_id: string | null; city_id: string | null }>(
      `SELECT group_id, city_id FROM users WHERE id = $1`,
      [userId],
    );
    if (u?.group_id) socket.join(`group:${u.group_id}`);
    if (u?.city_id) socket.join(`city:${u.city_id}`);
    socket.on('watch:city', (cityId: unknown) => {
      if (typeof cityId !== 'string' || cityId.length > 64) return;
      for (const r of socket.rooms) if (r.startsWith('city:')) socket.leave(r);
      socket.join(`city:${cityId}`);
    });
  });
  return io;
}

export function emitTo<E extends keyof ServerToClientEvents>(
  room: string,
  event: E,
  ...args: Parameters<ServerToClientEvents[E]>
) {
  io?.to(room).emit(event, ...args);
}

export function closeRealtime() {
  io?.close();
  io = null;
}
