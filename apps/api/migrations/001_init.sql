-- Empire Walk — initial schema (PostgreSQL 15+ with PostGIS 3)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

-- ───────────────────────── Cities ─────────────────────────
CREATE TABLE cities (
  id          text PRIMARY KEY,               -- slug, e.g. 'pune'
  name        text NOT NULL,
  country     text NOT NULL,
  boundary    geometry(MultiPolygon, 4326) NOT NULL,
  center      geography(Point, 4326) NOT NULL
);
CREATE INDEX cities_boundary_gix ON cities USING gist (boundary);

-- ───────────────────────── Users ─────────────────────────
CREATE TABLE users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext UNIQUE,
  phone               text UNIQUE,
  google_sub          text UNIQUE,
  password_hash       text,
  username            citext UNIQUE NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,24}$'),
  empire_name         text NOT NULL CHECK (char_length(empire_name) BETWEEN 3 AND 40),
  avatar_url          text,
  bio                 text,
  color               text NOT NULL,
  role                text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  city_id             text REFERENCES cities(id),
  group_id            uuid,
  weight_kg           real NOT NULL DEFAULT 70,
  map_theme           text NOT NULL DEFAULT 'neon_night',
  -- progression
  xp                  bigint NOT NULL DEFAULT 0,
  coins               bigint NOT NULL DEFAULT 0,
  level               int NOT NULL DEFAULT 1,
  contribution_points bigint NOT NULL DEFAULT 0,
  cells_owned         int NOT NULL DEFAULT 0,
  -- fitness (tracked separately from territory)
  total_distance_m    double precision NOT NULL DEFAULT 0,
  walk_distance_m     double precision NOT NULL DEFAULT 0,
  run_distance_m      double precision NOT NULL DEFAULT 0,
  total_steps         bigint NOT NULL DEFAULT 0,
  calories_kcal       bigint NOT NULL DEFAULT 0,
  active_time_s       bigint NOT NULL DEFAULT 0,
  streak_days         int NOT NULL DEFAULT 0,
  last_active_date    date,
  -- privacy
  profile_public      boolean NOT NULL DEFAULT true,
  show_on_nearby      boolean NOT NULL DEFAULT true,
  share_activity_feed boolean NOT NULL DEFAULT true,
  home_point          geography(Point, 4326),        -- never exposed via API
  home_privacy_radius_m int NOT NULL DEFAULT 0,
  location_consent_at timestamptz,
  presence_h3         text,                          -- coarse res-7 cell only
  presence_at         timestamptz,
  push_token          text,
  banned_at           timestamptz,
  ban_reason          text,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_presence_idx ON users (presence_h3) WHERE show_on_nearby;
CREATE INDEX users_city_idx ON users (city_id);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_codes (
  phone       text PRIMARY KEY,
  code_hash   text NOT NULL,
  expires_at  timestamptz NOT NULL,
  attempts    int NOT NULL DEFAULT 0
);

-- ───────────────────────── Groups ─────────────────────────
CREATE TABLE groups (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             citext UNIQUE NOT NULL CHECK (char_length(name) BETWEEN 3 AND 40),
  description      text,
  logo_url         text,
  color            text NOT NULL,
  leader_id        uuid NOT NULL REFERENCES users(id),
  is_public        boolean NOT NULL DEFAULT true,
  max_members      int NOT NULL DEFAULT 50,
  home_h3          text,           -- coarse res-7 cell for "groups near me"
  city_id          text REFERENCES cities(id),
  xp               bigint NOT NULL DEFAULT 0,
  total_distance_m double precision NOT NULL DEFAULT 0,
  cells_owned      int NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX groups_home_idx ON groups (home_h3) WHERE is_public;
ALTER TABLE users ADD CONSTRAINT users_group_fk FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE SET NULL;

CREATE TABLE group_members (
  group_id      uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, -- one empire group at a time
  role          text NOT NULL DEFAULT 'member' CHECK (role IN ('leader', 'member')),
  distance_m    double precision NOT NULL DEFAULT 0,
  cells_claimed int NOT NULL DEFAULT 0,
  xp            bigint NOT NULL DEFAULT 0,
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE group_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  inviter_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_id, invitee_id, status)
);

-- ───────────────────────── Activity sessions ─────────────────────────
CREATE TABLE activity_sessions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id          uuid REFERENCES groups(id) ON DELETE SET NULL,
  city_id           text REFERENCES cities(id),
  status            text NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'processing', 'verified', 'flagged', 'rejected')),
  territory_applied boolean NOT NULL DEFAULT false,
  activity_type     text NOT NULL DEFAULT 'walk' CHECK (activity_type IN ('walk', 'run')),
  source            text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto')),
  started_at        timestamptz NOT NULL DEFAULT now(),
  ended_at          timestamptz,
  distance_m        double precision NOT NULL DEFAULT 0,
  walk_distance_m   double precision NOT NULL DEFAULT 0,
  run_distance_m    double precision NOT NULL DEFAULT 0,
  discarded_m       double precision NOT NULL DEFAULT 0,
  steps             int NOT NULL DEFAULT 0,
  steps_unavailable boolean NOT NULL DEFAULT false,
  calories          int NOT NULL DEFAULT 0,
  moving_time_s     int NOT NULL DEFAULT 0,
  avg_speed_mps     real NOT NULL DEFAULT 0,
  new_cells         int NOT NULL DEFAULT 0,
  revisited_cells   int NOT NULL DEFAULT 0,
  foreign_cells     int NOT NULL DEFAULT 0,
  xp_earned         int NOT NULL DEFAULT 0,
  coins_earned      int NOT NULL DEFAULT 0,
  fraud_score       int NOT NULL DEFAULT 0,
  flags             text[] NOT NULL DEFAULT '{}',
  route             geometry(LineString, 4326),
  reviewed_by       uuid REFERENCES users(id),
  reviewed_at       timestamptz,
  review_note       text
);
CREATE INDEX sessions_user_idx ON activity_sessions (user_id, started_at DESC);
CREATE INDEX sessions_status_idx ON activity_sessions (status) WHERE status IN ('flagged', 'rejected');
CREATE INDEX sessions_group_time_idx ON activity_sessions (group_id, ended_at);

-- Raw fixes are kept for fraud review, then pruned by a retention job.
CREATE TABLE session_points (
  session_id  uuid NOT NULL REFERENCES activity_sessions(id) ON DELETE CASCADE,
  seq         int NOT NULL,
  t           bigint NOT NULL,
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  acc         real,
  alt         real,
  spd         real,
  mocked      boolean NOT NULL DEFAULT false,
  PRIMARY KEY (session_id, seq)
);

-- ───────────────────────── Territory ─────────────────────────
CREATE TABLE territory_cells (
  h3                      text PRIMARY KEY,           -- one owner per cell, ever-unique
  geom                    geometry(Polygon, 4326) NOT NULL,
  owner_user_id           uuid REFERENCES users(id) ON DELETE SET NULL,
  owner_group_id          uuid REFERENCES groups(id) ON DELETE SET NULL,
  city_id                 text REFERENCES cities(id),
  claimed_session_id      uuid REFERENCES activity_sessions(id) ON DELETE SET NULL,
  claimed_at              timestamptz NOT NULL DEFAULT now(),
  last_owner_activity_at  timestamptz NOT NULL DEFAULT now(),
  last_visit_at           timestamptz,
  visit_count             int NOT NULL DEFAULT 0,      -- visits by non-owners
  contribution_total      bigint NOT NULL DEFAULT 0
);
CREATE INDEX territory_geom_gix ON territory_cells USING gist (geom);
CREATE INDEX territory_owner_idx ON territory_cells (owner_user_id);
CREATE INDEX territory_group_idx ON territory_cells (owner_group_id);
CREATE INDEX territory_city_visits_idx ON territory_cells (city_id, visit_count DESC);

-- One contribution per visitor per cell per day (stops farming by walking in circles).
CREATE TABLE cell_visits (
  h3          text NOT NULL,
  visitor_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  session_id  uuid REFERENCES activity_sessions(id) ON DELETE SET NULL,
  visit_date  date NOT NULL DEFAULT current_date,
  points      int NOT NULL DEFAULT 0,
  PRIMARY KEY (h3, visitor_id, visit_date)
);
CREATE INDEX cell_visits_owner_idx ON cell_visits (owner_id, visit_date);

-- Areas where territory can never be claimed (private property, schools, military, etc.).
CREATE TABLE restricted_zones (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  reason      text NOT NULL DEFAULT 'private',
  geom        geometry(MultiPolygon, 4326) NOT NULL,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX restricted_geom_gix ON restricted_zones USING gist (geom);

CREATE TABLE territory_rules (
  key    text PRIMARY KEY,
  value  double precision NOT NULL,
  description text
);

CREATE TABLE landmarks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  description text,
  location    geography(Point, 4326) NOT NULL,
  radius_m    int NOT NULL DEFAULT 60,
  bonus_xp    int NOT NULL DEFAULT 250,
  city_id     text REFERENCES cities(id),
  active      boolean NOT NULL DEFAULT true
);
CREATE INDEX landmarks_gix ON landmarks USING gist (location);

CREATE TABLE landmark_visits (
  landmark_id uuid NOT NULL REFERENCES landmarks(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visit_date  date NOT NULL DEFAULT current_date,
  PRIMARY KEY (landmark_id, user_id, visit_date)
);

-- ───────────────────────── Challenges, battles, achievements ─────────────────────────
CREATE TABLE challenges (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL,
  description   text NOT NULL,
  period        text NOT NULL CHECK (period IN ('daily', 'weekly', 'special')),
  scope         text NOT NULL DEFAULT 'user' CHECK (scope IN ('user', 'group')),
  metric        text NOT NULL,
  target        double precision NOT NULL,
  reward_xp     int NOT NULL DEFAULT 0,
  reward_coins  int NOT NULL DEFAULT 0,
  reward_badge  text,
  starts_at     timestamptz,
  ends_at       timestamptz,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE challenge_progress (
  challenge_id  uuid NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  subject_id    uuid NOT NULL,          -- user id or group id depending on scope
  period_key    text NOT NULL,          -- e.g. '2026-12-21', '2026-W52', 'special'
  progress      double precision NOT NULL DEFAULT 0,
  completed_at  timestamptz,
  PRIMARY KEY (challenge_id, subject_id, period_key)
);

CREATE TABLE battles (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN ('group_vs_group', 'city_conquest')),
  title           text NOT NULL,
  city_id         text REFERENCES cities(id),
  group_a         uuid REFERENCES groups(id) ON DELETE CASCADE,
  group_b         uuid REFERENCES groups(id) ON DELETE CASCADE,
  metric          text NOT NULL DEFAULT 'new_cells' CHECK (metric IN ('new_cells', 'distance_m')),
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'finished', 'declined')),
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz NOT NULL,
  reward_xp       int NOT NULL DEFAULT 1000,
  winner_group_id uuid REFERENCES groups(id),
  created_by      uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_achievements (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key          text NOT NULL,
  earned_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

CREATE TABLE group_achievements (
  group_id     uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  key          text NOT NULL,
  earned_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, key)
);

-- ───────────────────────── Rewards shop ─────────────────────────
CREATE TABLE shop_items (
  key          text PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('map_theme', 'profile_frame', 'title')),
  name         text NOT NULL,
  description  text,
  price_coins  int NOT NULL,
  min_level    int NOT NULL DEFAULT 1
);
CREATE TABLE user_items (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_key     text NOT NULL REFERENCES shop_items(key),
  acquired_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_key)
);

-- ───────────────────────── Social ─────────────────────────
CREATE TABLE follows (
  follower_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);

CREATE TABLE posts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('achievement', 'expansion', 'level_up', 'session', 'text')),
  body        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}',
  hidden_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX posts_user_idx ON posts (user_id, created_at DESC);

CREATE TABLE post_likes (
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE post_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  hidden_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        text NOT NULL,
  title       text NOT NULL,
  body        text NOT NULL,
  data        jsonb NOT NULL DEFAULT '{}',
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- ───────────────────────── Moderation ─────────────────────────
CREATE TABLE reports (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL DEFAULT 'report' CHECK (kind IN ('report', 'complaint')),
  reporter_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  target_user_id  uuid REFERENCES users(id) ON DELETE CASCADE,
  target_group_id uuid REFERENCES groups(id) ON DELETE CASCADE,
  target_post_id  uuid REFERENCES posts(id) ON DELETE CASCADE,
  reason          text NOT NULL,
  details         text,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  resolution      text,
  resolved_by     uuid REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  admin_id    uuid REFERENCES users(id),
  action      text NOT NULL,
  target      text,
  details     jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);
