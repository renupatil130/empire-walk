import { io, Socket } from 'socket.io-client';
import type { ServerToClientEvents } from '@empire/shared';
import { API_URL, getAccessToken } from './api/client';

let socket: Socket<ServerToClientEvents> | null = null;

export function connectRealtime() {
  if (socket) return socket;
  socket = io(API_URL, {
    transports: ['websocket'],
    auth: (cb) => cb({ token: getAccessToken() }),
    reconnectionDelayMax: 10_000,
  });
  return socket;
}

export function disconnectRealtime() {
  socket?.disconnect();
  socket = null;
}

export function useSocket() {
  return socket;
}

export function onRealtime<E extends keyof ServerToClientEvents>(event: E, fn: ServerToClientEvents[E]) {
  const s = socket ?? connectRealtime();
  s.on(event, fn as any);
  return () => {
    s.off(event, fn as any);
  };
}

export function watchCity(cityId: string) {
  (socket as any)?.emit('watch:city', cityId);
}

/** Reconnect so the server re-joins group/city rooms after a membership change. */
export function reconnectRealtime() {
  disconnectRealtime();
  connectRealtime();
}
