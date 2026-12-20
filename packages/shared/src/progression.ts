import { REWARDS } from './constants';

export interface EmpireLevel {
  level: number;
  key: string;
  title: string;
  badge: string;
  color: string;
  requires: { xp: number; cells: number; distanceKm: number };
}

export const EMPIRE_LEVELS: EmpireLevel[] = [
  { level: 1, key: 'village_founder', title: 'Village Founder', badge: '🏕️', color: '#7CFFCB',
    requires: { xp: 0, cells: 0, distanceKm: 0 } },
  { level: 2, key: 'territory_explorer', title: 'Territory Explorer', badge: '🧭', color: '#00F0FF',
    requires: { xp: 2_000, cells: 75, distanceKm: 15 } },
  { level: 3, key: 'kingdom_builder', title: 'Kingdom Builder', badge: '🏰', color: '#9D4EDD',
    requires: { xp: 12_000, cells: 500, distanceKm: 100 } },
  { level: 4, key: 'empire_ruler', title: 'Empire Ruler', badge: '👑', color: '#FF2E88',
    requires: { xp: 45_000, cells: 2_000, distanceKm: 400 } },
  { level: 5, key: 'legendary_emperor', title: 'Legendary Emperor', badge: '🐉', color: '#FFB800',
    requires: { xp: 150_000, cells: 7_500, distanceKm: 1_200 } },
];

export interface ProgressStats {
  xp: number;
  cells: number;
  distanceKm: number;
}

export function levelFor(stats: ProgressStats): EmpireLevel {
  let current = EMPIRE_LEVELS[0];
  for (const l of EMPIRE_LEVELS) {
    if (stats.xp >= l.requires.xp && stats.cells >= l.requires.cells && stats.distanceKm >= l.requires.distanceKm) {
      current = l;
    }
  }
  return current;
}

/** Progress (0–1) toward the next level per requirement; null at max level. */
export function progressToNext(stats: ProgressStats) {
  const cur = levelFor(stats);
  const next = EMPIRE_LEVELS.find((l) => l.level === cur.level + 1);
  if (!next) return null;
  const frac = (have: number, from: number, to: number) =>
    to <= from ? 1 : Math.max(0, Math.min(1, (have - from) / (to - from)));
  const xp = frac(stats.xp, cur.requires.xp, next.requires.xp);
  const cells = frac(stats.cells, cur.requires.cells, next.requires.cells);
  const distance = frac(stats.distanceKm, cur.requires.distanceKm, next.requires.distanceKm);
  return { next, xp, cells, distance, overall: Math.min(xp, cells, distance) };
}

/**
 * Estimated calories. Uses the common net-cost approximation:
 * walking ≈ 0.5 kcal/kg/km, running ≈ 1.0 kcal/kg/km. Clearly labelled "estimated" in the UI.
 */
export function estimateCalories(walkM: number, runM: number, weightKg = 70): number {
  return Math.round(weightKg * ((walkM / 1000) * 0.5 + (runM / 1000) * 1.0));
}

export interface SessionRewardInput {
  verifiedDistanceM: number;
  newCells: number;
  ownRevisits: number;
  foreignVisits: number;
  landmarks: number;
}

export function sessionRewards(i: SessionRewardInput) {
  const km = i.verifiedDistanceM / 1000;
  const xp = Math.round(
    km * REWARDS.xpPerKm +
      i.newCells * REWARDS.xpPerNewCell +
      i.ownRevisits * REWARDS.xpPerOwnCellRevisit +
      i.foreignVisits * REWARDS.xpPerForeignCellVisit +
      i.landmarks * REWARDS.landmarkBonusXp,
  );
  const coins = Math.round(km * REWARDS.coinsPerKm + i.newCells * REWARDS.coinsPerNewCell);
  return { xp, coins };
}
