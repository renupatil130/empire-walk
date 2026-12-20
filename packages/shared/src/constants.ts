/**
 * Core game tuning. The server is the source of truth; admins can override many of
 * these at runtime through the `territory_rules` table (see apps/api).
 */

/** H3 resolution for territory cells. Res 11 ≈ 2,150 m² per hex (~25 m edge) — street-sized. */
export const TERRITORY_H3_RES = 11;

/** Coarse resolution used for "nearby" discovery so precise locations are never exposed. Res 7 ≈ 5 km². */
export const PRESENCE_H3_RES = 7;

/** Approximate area of one territory cell in m² (H3 res 11 average). */
export const CELL_AREA_M2 = 2149.6;

export const ACTIVITY_LIMITS = {
  /** Fastest plausible human running pace sustained between two fixes (m/s) ≈ 23 km/h. */
  maxSegmentSpeedMps: 6.5,
  /** Above this average speed for a session we assume a vehicle. ≈ 18 km/h. */
  maxAverageSpeedMps: 5.0,
  /** Below this, a segment counts as walking; above, running. ≈ 8.3 km/h. */
  runThresholdMps: 2.3,
  /** GPS fixes worse than this horizontal accuracy (m) are discarded. */
  maxAccuracyM: 35,
  /** A jump larger than this between consecutive fixes is a teleport. */
  teleportDistanceM: 400,
  /** Plausible stride length range in metres (steps vs distance consistency). */
  minStrideM: 0.3,
  maxStrideM: 2.4,
  /** Minimum verified distance for a session to claim anything. */
  minSessionDistanceM: 100,
  /** Fraud score at or above which a session is rejected and sent for review. */
  rejectFraudScore: 60,
  /** Fraud score at or above which a session is credited but flagged for admin review. */
  flagFraudScore: 30,
} as const;

export const REWARDS = {
  xpPerKm: 100,
  xpPerNewCell: 15,
  xpPerOwnCellRevisit: 1,
  /** Points a territory owner earns each time another player walks through their cell. */
  contributionPointsPerVisit: 5,
  /** The visitor also earns a little XP for exploring someone else's empire. */
  xpPerForeignCellVisit: 2,
  coinsPerKm: 10,
  coinsPerNewCell: 2,
  /** Daily upkeep reward per active (recently walked) cell. */
  coinsPerActiveCellDaily: 0.2,
  landmarkBonusXp: 250,
} as const;

/** Default territory rules; admins can change these in the database. */
export const DEFAULT_TERRITORY_RULES = {
  /** Days without the owner (or their group) walking a cell before it starts fading. */
  fadeAfterDays: 21,
  /** Days without activity after which a cell returns to unclaimed. */
  releaseAfterDays: 45,
  /** Max new cells a single user can claim per day (anti-farming). */
  maxNewCellsPerDay: 600,
  /** Cells count as "active" for upkeep rewards when walked within this many days. */
  activeWindowDays: 7,
} as const;

export type TerritoryRules = { [K in keyof typeof DEFAULT_TERRITORY_RULES]: number };

/** Neon palette handed out to empires so neighbours look distinct on the map. */
export const EMPIRE_COLORS = [
  '#00F0FF', '#FF2E88', '#9D4EDD', '#39FF14', '#FFB800', '#FF5F1F',
  '#2DE2E6', '#F706CF', '#7CFFCB', '#FFE600', '#5E60CE', '#FF3864',
] as const;
