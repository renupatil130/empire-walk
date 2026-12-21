import type { TrackPoint } from './geo';

export type ChallengeMetric =
  | 'distance_m'
  | 'new_cells'
  | 'foreign_cells_visited'
  | 'sessions'
  | 'streak_days'
  | 'group_distance_m'
  | 'landmarks';

export type ChallengePeriod = 'daily' | 'weekly' | 'special';

export interface PublicUser {
  id: string;
  username: string;
  empireName: string;
  avatarUrl: string | null;
  color: string;
  level: number;
  levelTitle: string;
  cityId: string | null;
}

export interface MeResponse extends PublicUser {
  email: string | null;
  phone: string | null;
  role: 'user' | 'admin';
  groupId: string | null;
  stats: UserStats;
  privacy: PrivacySettings;
}

export interface UserStats {
  xp: number;
  coins: number;
  totalDistanceM: number;
  walkDistanceM: number;
  runDistanceM: number;
  totalSteps: number;
  caloriesKcal: number;
  activeTimeS: number;
  cellsOwned: number;
  areaM2: number;
  contributionPoints: number;
  streakDays: number;
}

export interface PrivacySettings {
  profilePublic: boolean;
  showOnNearby: boolean;
  shareActivityFeed: boolean;
  /** Territory within this radius (m) of the user's declared home is never claimed/shown. */
  homePrivacyRadiusM: number;
}

export interface PointBatch {
  points: TrackPoint[];
  /** Cumulative steps since session start, from the device pedometer. */
  steps?: number;
}

export interface SessionSummary {
  id: string;
  status: 'active' | 'verified' | 'flagged' | 'rejected';
  activityType: 'walk' | 'run';
  startedAt: string;
  endedAt: string | null;
  distanceM: number;
  steps: number;
  calories: number;
  movingTimeS: number;
  avgSpeedMps: number;
  newCells: number;
  revisitedCells: number;
  foreignCells: number;
  xpEarned: number;
  coinsEarned: number;
  fraudScore: number;
  flags: string[];
}

export interface TerritoryCellDto {
  h3: string;
  ownerUserId: string | null;
  ownerGroupId: string | null;
  color: string;
  ownerName: string | null;
  visitCount: number;
  state: 'active' | 'fading';
  /** GeoJSON ring [lng, lat][] */
  polygon: [number, number][];
}

/** Realtime events pushed over socket.io */
export interface ServerToClientEvents {
  'territory:claimed': (e: { userId: string; groupId: string | null; cells: string[]; color: string }) => void;
  'territory:contribution': (e: { ownerId: string; visitorId: string; cells: number; points: number }) => void;
  'group:activity': (e: { groupId: string; userId: string; username: string; distanceM: number; newCells: number }) => void;
  'notification': (e: { id: string; type: string; title: string; body: string }) => void;
  'chat:message': (m: ChatMessage) => void;
  'chat:deleted': (e: { groupId: string; id: string }) => void;
}

export interface ChatMessage {
  id: string;
  groupId: string;
  kind: 'text' | 'system' | 'rally';
  body: string;
  /** rally: { lat, lng, label, meetAt } — a public meeting point for a group expedition */
  payload: Record<string, any>;
  createdAt: string;
  hidden: boolean;
  user: { id: string; username: string; empireName: string; avatarUrl: string | null; color: string; crest: Crest } | null;
}

/** Heraldic crest an empire or alliance designs for itself. */
export interface Crest {
  shield?: 'heater' | 'round' | 'kite' | 'banner';
  division?: 'plain' | 'per-pale' | 'per-fess' | 'quarterly' | 'chevron' | 'bend';
  emblem?: 'crown' | 'tower' | 'sun' | 'star' | 'swords' | 'lion' | 'eagle' | 'flame' | 'mountain' | 'lotus';
  primary?: string;
  secondary?: string;
  metal?: 'gold' | 'silver';
}
