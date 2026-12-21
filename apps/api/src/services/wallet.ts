import type { PoolClient } from 'pg';
import { one } from '../db';
import { bad } from '../http';

export type CoinKind = 'gold' | 'silver' | 'bronze';
const COL: Record<CoinKind, string> = { gold: 'gold_coins', silver: 'silver_coins', bronze: 'bronze_coins' };

/**
 * Every coin movement goes through here: the balance column and the append-only ledger are
 * updated in the same transaction, so balances can always be audited and reconstructed.
 * Debits fail (and roll back the caller's transaction) if the balance would go negative.
 */
export async function moveCoins(
  c: PoolClient,
  userId: string,
  kind: CoinKind,
  amount: number,
  reason: string,
  ref?: { type: string; id: string },
): Promise<number> {
  if (!Number.isInteger(amount) || amount === 0) return currentBalance(c, userId, kind);
  const col = COL[kind];
  const row = await one<{ balance: string }>(
    `UPDATE users SET ${col} = ${col} + $2 WHERE id = $1 AND ${col} + $2 >= 0 RETURNING ${col} AS balance`,
    [userId, amount], c);
  if (!row) throw bad(`Not enough ${kind} coins`);
  await c.query(
    `INSERT INTO coin_ledger (user_id, kind, amount, balance, reason, ref_type, ref_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, kind, amount, row.balance, reason, ref?.type ?? null, ref?.id ?? null]);
  return Number(row.balance);
}

async function currentBalance(c: PoolClient, userId: string, kind: CoinKind) {
  const r = await one<{ b: string }>(`SELECT ${COL[kind]} AS b FROM users WHERE id = $1`, [userId], c);
  return Number(r?.b ?? 0);
}
