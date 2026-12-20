import { DEFAULT_TERRITORY_RULES, TerritoryRules } from '@empire/shared';
import { q } from '../db';

let cache: { at: number; rules: TerritoryRules & Record<string, number> } | null = null;

export async function getRules(): Promise<TerritoryRules & Record<string, number>> {
  if (cache && Date.now() - cache.at < 60_000) return cache.rules;
  const rows = await q<{ key: string; value: number }>(`SELECT key, value FROM territory_rules`);
  const rules: Record<string, number> = { ...DEFAULT_TERRITORY_RULES, pointRetentionDays: 30 };
  for (const r of rows) rules[r.key] = Number(r.value);
  cache = { at: Date.now(), rules: rules as any };
  return cache.rules;
}

export function invalidateRules() {
  cache = null;
}
