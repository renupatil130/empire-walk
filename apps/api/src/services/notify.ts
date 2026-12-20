import { Expo, ExpoPushMessage } from 'expo-server-sdk';
import { Db, one, pool } from '../db';
import { emitTo } from '../realtime';

const expo = new Expo();

/**
 * Store a notification, push it to connected sockets and (best-effort) to the
 * device via Expo push. Push failures never break the calling request.
 */
export async function notify(
  userId: string,
  type: string,
  title: string,
  body: string,
  data: Record<string, unknown> = {},
  db: Db = pool,
) {
  const row = await one<{ id: string }>(
    `INSERT INTO notifications (user_id, type, title, body, data) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [userId, type, title, body, data],
    db,
  );
  // Defer side effects until after the surrounding transaction has had a chance to commit.
  setImmediate(() => {
    emitTo(`user:${userId}`, 'notification', { id: row!.id, type, title, body });
    void sendPush(userId, title, body, { type, ...data });
  });
  return row!.id;
}

async function sendPush(userId: string, title: string, body: string, data: Record<string, unknown>) {
  try {
    const u = await one<{ push_token: string | null }>(`SELECT push_token FROM users WHERE id = $1`, [userId]);
    if (!u?.push_token || !Expo.isExpoPushToken(u.push_token)) return;
    const msg: ExpoPushMessage = { to: u.push_token, title, body, data, sound: 'default' };
    await expo.sendPushNotificationsAsync([msg]);
  } catch {
    /* push is best-effort */
  }
}
