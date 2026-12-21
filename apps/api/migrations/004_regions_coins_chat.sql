-- Empire Walk v2: India regions, three-coin economy, redemptions, alliance chat, 5K rankings, crests.

-- ───────────── Regions (country → state → district) ─────────────
CREATE TABLE regions (
  id         text PRIMARY KEY,                 -- 'in', 'in-27', 'in-27-pune'
  level      text NOT NULL CHECK (level IN ('country', 'state', 'district')),
  name       text NOT NULL,
  parent_id  text REFERENCES regions(id),
  code       text,
  geom       geometry(MultiPolygon, 4326),
  centroid   geography(Point, 4326)
);
CREATE INDEX regions_geom_gix ON regions USING gist (geom);
CREATE INDEX regions_parent_idx ON regions (parent_id);

ALTER TABLE activity_sessions
  ADD COLUMN country_id  text REFERENCES regions(id),
  ADD COLUMN state_id    text REFERENCES regions(id),
  ADD COLUMN district_id text REFERENCES regions(id),
  ADD COLUMN best_5k_s   int;
CREATE INDEX sessions_5k_idx ON activity_sessions (ended_at, best_5k_s) WHERE best_5k_s IS NOT NULL AND status = 'verified';
CREATE INDEX sessions_district_idx ON activity_sessions (district_id, ended_at) WHERE status = 'verified';
CREATE INDEX sessions_state_idx ON activity_sessions (state_id, ended_at) WHERE status = 'verified';

ALTER TABLE users
  ADD COLUMN country_id  text REFERENCES regions(id),
  ADD COLUMN state_id    text REFERENCES regions(id),
  ADD COLUMN district_id text REFERENCES regions(id),
  ADD COLUMN crest       jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN title       text,
  ADD COLUMN gold_coins   bigint NOT NULL DEFAULT 0 CHECK (gold_coins >= 0),
  ADD COLUMN silver_coins bigint NOT NULL DEFAULT 0 CHECK (silver_coins >= 0);
-- The original single currency becomes Bronze (in-app only).
ALTER TABLE users RENAME COLUMN coins TO bronze_coins;
ALTER TABLE users ADD CONSTRAINT users_bronze_nonneg CHECK (bronze_coins >= 0);
ALTER TABLE shop_items RENAME COLUMN price_coins TO price_bronze;

ALTER TABLE groups ADD COLUMN crest jsonb NOT NULL DEFAULT '{}', ADD COLUMN district_id text REFERENCES regions(id);
ALTER TABLE territory_cells ADD COLUMN district_id text REFERENCES regions(id);
ALTER TABLE group_members ADD COLUMN last_read_at timestamptz NOT NULL DEFAULT now();

-- ───────────── Wallet ledger (every coin movement, append-only) ─────────────
CREATE TABLE coin_ledger (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('gold', 'silver', 'bronze')),
  amount      int NOT NULL,                     -- positive credit, negative debit
  balance     bigint NOT NULL,                  -- balance after this entry
  reason      text NOT NULL,                    -- 'coin_spot', 'ad_reward', 'challenge', 'redemption', 'refund', ...
  ref_type    text,
  ref_id      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coin_ledger_user_idx ON coin_ledger (user_id, created_at DESC);

-- ───────────── Coin spots & scheduled drops ─────────────
CREATE TABLE coin_spots (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  kinds       text[] NOT NULL DEFAULT '{gold,silver}',   -- which coins this spot can hold
  location    geography(Point, 4326) NOT NULL,
  radius_m    int NOT NULL DEFAULT 40,
  source      text NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'osm', 'landmark', 'partner')),
  source_ref  text UNIQUE,                                 -- e.g. 'osm:way/123'
  category    text,                                        -- park, monument, square, ...
  district_id text REFERENCES regions(id),
  active      boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coin_spots_gix ON coin_spots USING gist (location);

CREATE TABLE coin_drops (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  spot_id     uuid NOT NULL REFERENCES coin_spots(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('gold', 'silver')),
  amount      int NOT NULL,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  max_claims  int NOT NULL,
  claims      int NOT NULL DEFAULT 0,
  UNIQUE (spot_id, kind, starts_at)
);
CREATE INDEX coin_drops_live_idx ON coin_drops (ends_at, starts_at);

CREATE TABLE coin_claims (
  drop_id     uuid NOT NULL REFERENCES coin_drops(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id  uuid REFERENCES activity_sessions(id) ON DELETE SET NULL,
  kind        text NOT NULL,
  amount      int NOT NULL,
  -- pending until the walk it was collected on is verified
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'voided')),
  claimed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (drop_id, user_id)
);
CREATE INDEX coin_claims_session_idx ON coin_claims (session_id);

-- ───────────── Rewarded ads (Bronze) ─────────────
CREATE TABLE ad_rewards (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nonce           text NOT NULL UNIQUE,
  status          text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'rewarded', 'expired')),
  amount          int NOT NULL DEFAULT 0,
  transaction_id  text UNIQUE,
  ad_unit         text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  rewarded_at     timestamptz
);
CREATE INDEX ad_rewards_user_day_idx ON ad_rewards (user_id, rewarded_at);

-- ───────────── KYC, partners, offers, coupons, redemptions ─────────────
CREATE TABLE kyc (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  full_name    text NOT NULL,
  pan_enc      text NOT NULL,            -- AES-256-GCM, key from KYC_ENCRYPTION_KEY
  pan_hash     text NOT NULL UNIQUE,     -- one account per PAN
  pan_last4    text NOT NULL,
  upi_id       text NOT NULL UNIQUE,     -- one account per UPI ID
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  note         text,
  reviewed_by  uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE partners (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  category    text NOT NULL DEFAULT 'shop',
  address     text,
  location    geography(Point, 4326),
  district_id text REFERENCES regions(id),
  contact     text,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE offers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id      uuid REFERENCES partners(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('shop_offer', 'gift_coupon')),
  title           text NOT NULL,
  description     text,
  coin_kind       text NOT NULL CHECK (coin_kind IN ('gold', 'silver', 'bronze')),
  coin_cost       int NOT NULL CHECK (coin_cost > 0),
  discount_pct    int CHECK (discount_pct BETWEEN 1 AND 100),
  value_paise     int,                    -- face value of gift coupons
  stock           int,                    -- NULL = unlimited (shop offers)
  per_user_limit  int NOT NULL DEFAULT 1,
  image_url       text,
  starts_at       timestamptz,
  ends_at         timestamptz,
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  -- Google rewarded-ad policy: ad-earned (bronze) coins can never buy gift cards, and
  -- discounts on physical items bought with them are capped at 25%.
  CONSTRAINT bronze_policy CHECK (coin_kind <> 'bronze' OR (kind = 'shop_offer' AND discount_pct IS NOT NULL AND discount_pct <= 25))
);

CREATE TABLE coupon_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id     uuid NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  code         text NOT NULL,
  assigned_to  uuid REFERENCES users(id) ON DELETE SET NULL,
  assigned_at  timestamptz,
  UNIQUE (offer_id, code)
);

CREATE TABLE redemptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          text NOT NULL CHECK (type IN ('cash', 'offer')),
  offer_id      uuid REFERENCES offers(id),
  gold          int NOT NULL DEFAULT 0,
  silver        int NOT NULL DEFAULT 0,
  bronze        int NOT NULL DEFAULT 0,
  value_paise   int NOT NULL DEFAULT 0,
  withheld_paise int NOT NULL DEFAULT 0,
  status        text NOT NULL CHECK (status IN ('pending', 'approved', 'processing', 'paid', 'rejected', 'failed', 'issued', 'used')),
  coupon_code   text,
  upi_id        text,
  payout_ref    text,
  note          text,
  admin_id      uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX redemptions_user_idx ON redemptions (user_id, created_at DESC);
CREATE INDEX redemptions_status_idx ON redemptions (status) WHERE status IN ('pending', 'approved', 'processing');
CREATE UNIQUE INDEX redemptions_coupon_idx ON redemptions (coupon_code) WHERE coupon_code IS NOT NULL;

-- ───────────── Alliance chat ─────────────
CREATE TABLE group_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id     uuid REFERENCES users(id) ON DELETE SET NULL,   -- NULL for system messages
  kind        text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'system', 'rally')),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  payload     jsonb NOT NULL DEFAULT '{}',
  hidden_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX group_messages_idx ON group_messages (group_id, created_at DESC);
ALTER TABLE reports ADD COLUMN target_message_id uuid REFERENCES group_messages(id) ON DELETE CASCADE;

-- ───────────── Economy rules (admin-editable) ─────────────
INSERT INTO territory_rules (key, value, description) VALUES
  ('goldPerDrop', 5, 'Gold coins per Sunday coin-spot collection'),
  ('silverPerDrop', 10, 'Silver coins per coin-spot collection (every 2 days)'),
  ('goldDropMaxClaims', 50, 'Players who can collect each gold drop'),
  ('silverDropMaxClaims', 100, 'Players who can collect each silver drop'),
  ('bronzePerAd', 10, 'Bronze coins per rewarded ad watched'),
  ('maxAdsPerDay', 5, 'Rewarded ads that pay bronze per player per day'),
  ('goldValuePaise', 100, 'Cash value of one gold coin in paise (100 = Rs 1)'),
  ('silverValuePaise', 20, 'Cash value of one silver coin in paise'),
  ('minCashoutPaise', 10000, 'Minimum cash-out in paise (10000 = Rs 100)'),
  ('maxCashoutPerMonthPaise', 200000, 'Maximum cash-out per player per calendar month in paise'),
  ('cashoutMinAccountDays', 14, 'Account age in days before cash-out is allowed'),
  ('withholdingPercent', 0, 'Percentage withheld from cash-outs (set per tax advice)')
ON CONFLICT (key) DO NOTHING;
