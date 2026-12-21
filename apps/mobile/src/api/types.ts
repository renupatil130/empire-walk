import type { Crest } from '@empire/shared';

export interface Me {
  id: string;
  username: string;
  empireName: string;
  avatarUrl: string | null;
  bio: string | null;
  color: string;
  level: number;
  levelTitle: string;
  levelBadge: string;
  cityId: string | null;
  role: 'user' | 'admin';
  groupId: string | null;
  mapTheme: string;
  weightKg: number;
  hasHome: boolean;
  locationConsentAt: string | null;
  crest: Crest;
  title: string | null;
  region: { districtId: string; district: string; stateId: string; state: string } | null;
  stats: {
    xp: number; gold: number; silver: number; bronze: number; totalDistanceM: number; walkDistanceM: number; runDistanceM: number; totalSteps: number;
    caloriesKcal: number; activeTimeS: number; cellsOwned: number; areaM2: number; contributionPoints: number; streakDays: number;
  };
  privacy: { profilePublic: boolean; showOnNearby: boolean; shareActivityFeed: boolean; homePrivacyRadiusM: number };
  progress: null | {
    next: { level: number; title: string; badge: string; color: string; requires: { xp: number; cells: number; distanceKm: number } };
    xp: number; cells: number; distance: number; overall: number;
  };
}

export interface Cell {
  h3: string;
  ownerUserId: string | null;
  ownerGroupId: string | null;
  ownerName: string | null;
  username: string | null;
  groupName: string | null;
  color: string;
  groupColor: string | null;
  visitCount: number;
  state: 'active' | 'fading';
  relation: 'mine' | 'group' | 'other';
  polygon: [number, number][];
}

export interface Cluster {
  lat: number; lng: number; total: number; owner_cells: number; color: string; name: string; owner: string; by_group: boolean;
}

export interface Session {
  id: string; status: 'active' | 'verified' | 'flagged' | 'rejected'; activityType: 'walk' | 'run';
  startedAt: string; endedAt: string | null; distanceM: number; steps: number; calories: number; movingTimeS: number;
  avgSpeedMps: number; newCells: number; revisitedCells: number; foreignCells: number; xpEarned: number; coinsEarned: number;
  fraudScore: number; flags: string[]; route: { type: 'LineString'; coordinates: [number, number][] } | null;
}

export interface Group {
  crest?: Crest; districtId?: string | null; district?: string | null;
  id: string; name: string; description: string | null; logoUrl: string | null; color: string; leaderId: string;
  isPublic: boolean; maxMembers: number; xp: number; totalDistanceM: number; cellsOwned: number; areaM2: number; members?: number;
}

export interface GroupDetail extends Group {
  isMember: boolean; rank: number; achievements: { key: string; earned_at: string }[];
  memberList: { userId: string; role: 'leader' | 'member'; username: string; empireName: string; avatarUrl: string | null;
    color: string; level: number; distanceM: number; cellsClaimed: number; xp: number }[];
}

export interface Challenge {
  id: string; title: string; description: string; period: 'daily' | 'weekly' | 'special'; scope: 'user' | 'group';
  metric: string; target: number; rewardXp: number; rewardCoins: number; progress: number; completedAt: string | null; available: boolean;
}

export interface Post {
  id: string; kind: string; body: string; payload: any; created_at: string; user_id: string; username: string;
  empire_name: string; avatar_url: string | null; color: string; level: number; likes: number; comments: number; liked: boolean;
}

export interface Wallet {
  gold: number; silver: number; bronze: number; pending: { gold?: number; silver?: number };
  cashValuePaise: number;
  rates: { goldValuePaise: number; silverValuePaise: number; minCashoutPaise: number; maxCashoutPerMonthPaise: number; withholdingPercent: number };
  schedule: { goldLive: boolean; goldEndsAt: string | null; nextGoldAt: string; silverEndsAt: string };
  ads: { perAd: number; maxPerDay: number; watchedToday: number };
  ledger: { kind: 'gold' | 'silver' | 'bronze'; amount: number; balance: number; reason: string; created_at: string }[];
}

export interface CoinDrop {
  dropId: string; spotId: string; name: string; category: string | null; kind: 'gold' | 'silver'; amount: number;
  lat: number; lng: number; radiusM: number; distanceM: number; remaining: number; endsAt: string; collected: boolean;
}

export interface Offer {
  id: string; kind: 'shop_offer' | 'gift_coupon'; title: string; description: string | null; coin_kind: 'gold' | 'silver' | 'bronze';
  coin_cost: number; discount_pct: number | null; value_paise: number | null; partner: string | null; category: string | null;
  address: string | null; distance_m: number | null; available: number | null; redeemed_by_me: number; per_user_limit: number; ends_at: string | null;
}
