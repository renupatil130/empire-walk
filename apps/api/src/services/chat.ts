import type { PoolClient } from 'pg';
import { Db, one, pool } from '../db';
import { emitTo } from '../realtime';

export function serializeMessage(m: any) {
  return {
    id: m.id, groupId: m.group_id, kind: m.kind, body: m.hidden_at ? '[message removed]' : m.body, payload: m.hidden_at ? {} : m.payload,
    createdAt: m.created_at, hidden: !!m.hidden_at,
    user: m.user_id ? { id: m.user_id, username: m.username, empireName: m.empire_name, avatarUrl: m.avatar_url, color: m.color, crest: m.crest } : null,
  };
}

export async function loadMessage(id: string, db: Db = pool) {
  return one(
    `SELECT m.*, u.username, u.empire_name, u.avatar_url, u.color, u.crest
       FROM group_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = $1`, [id], db);
}

/** Announce something to the alliance (conquests, joins, battles). */
export async function postSystemMessage(c: PoolClient | Db, groupId: string, body: string, payload: Record<string, unknown> = {}) {
  const m = await one(
    `INSERT INTO group_messages (group_id, kind, body, payload) VALUES ($1, 'system', $2, $3) RETURNING *`,
    [groupId, body.slice(0, 1000), payload], c);
  setImmediate(() => emitTo(`group:${groupId}`, 'chat:message', serializeMessage(m)));
  return m;
}
