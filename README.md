# Empire Walk — Walk, Run & Conquer

> **Deploying and getting a test APK:** follow [docs/DEPLOY.md](docs/DEPLOY.md) (Neon + Render + GitHub Actions).

A real-world empire-building strategy game, social community and fitness app. Every verified step claims hexagonal territory on a 3D satellite map of your city. Other players walking through your land keep it yours and pay you tribute. Alliances plan conquests in their war council, collect gold and silver treasure across the city, and compete in 5 km, district, state and national rankings.

```
apps/
  api/      Node 22 + Fastify + PostgreSQL/PostGIS + socket.io (game server, admin API)
  mobile/   Expo SDK 58 / React Native app for iOS and Android (expo-router)
  admin/    Vite + React admin dashboard ("Imperial Command")
packages/
  shared/   Game rules shared by server and app: anti-cheat, H3 territory, levels, rewards
```

## Quick start

```bash
# 1. Database (PostGIS) + API
docker compose up -d db
cp apps/api/.env.example apps/api/.env
npm install
npm run build:shared
npm run migrate
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' npm run seed -- --demo   # --demo adds 4 players around Pune
npm run import:regions -w @empire/api -- --bundled     # India's 37 states/UTs and 792 districts (data/india-regions.geojson.gz)
npm run import:spots -w @empire/api -- --district in-27-pune   # optional: auto coin spots at public places from OpenStreetMap
npm run dev:api                      # http://localhost:4000

# 2. Admin dashboard
npm run dev:admin                    # http://localhost:5173 (sign in with the ADMIN_* account)

# 3. Mobile app (separate install, Expo prefers its own node_modules)
cd apps/mobile
npm install
EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000 npx expo run:android   # or run:ios
```

The app uses native modules (background location, Apple Health, Health Connect, maps), so run it as a **development build** (`expo run:*` or EAS Build), not in Expo Go.

Tests: `npm test` runs the shared rule tests and an end-to-end API suite against a real PostGIS database (migrate + seed first).

### Configuration you need to provide

| What | Where |
|---|---|
| `JWT_SECRET` (long random string) | `apps/api/.env` |
| Google sign-in client IDs | `GOOGLE_CLIENT_IDS` (API) and `EXPO_PUBLIC_GOOGLE_WEB_ID/_IOS_ID/_ANDROID_ID` (app) |
| SMS for phone OTP | `SMS_PROVIDER=twilio` + Twilio creds. `console` (dev only) logs codes and is blocked in production |
| Mapbox (3D satellite map) | `EXPO_PUBLIC_MAPBOX_TOKEN` (public `pk.` token) in the app; `RNMAPBOX_MAPS_DOWNLOAD_TOKEN` (secret, DOWNLOADS:READ) at build time |
| AdMob (Bronze coins) | `ADMOB_ANDROID_APP_ID`, `ADMOB_IOS_APP_ID`, `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID/_IOS`. Turn on **server-side verification** for the rewarded unit with callback `https://<api>/ads/admob/ssv`. Defaults are Google's test IDs. `ADS_DEV_MODE=true` (non-production) adds a fake "ad watched" endpoint for local testing |
| UPI payouts | `RAZORPAYX_KEY_ID`, `RAZORPAYX_KEY_SECRET`, `RAZORPAYX_ACCOUNT_NUMBER`, `RAZORPAYX_WEBHOOK_SECRET` (webhook URL `https://<api>/payouts/razorpay/webhook`). Without them, admins pay manually and record the UTR |
| KYC encryption | `KYC_ENCRYPTION_KEY`: 32 random bytes (hex or base64). Required in production; PANs are AES-256-GCM encrypted |
| Push notifications | EAS project ID in `app.config.ts` → `extra.eas.projectId` |
| Image storage | Uploads go to local disk (`UPLOAD_DIR`). Swap `apps/api/src/uploads.ts` for S3/GCS in production |
| Cities | Seeded as bounding boxes for 8 cities (city boards). District/state/national boards use the real India boundaries above |

## How the game works

**Territory = H3 hexagons** (resolution 11, ≈2,150 m², ~25 m edge, about one street segment). A verified route is converted into the hexes it passes through. Gaps between GPS fixes are filled along the shortest hex path. Each hex is a row in `territory_cells` with its PostGIS polygon. The primary key on the hex ID makes double-claiming impossible.

| Situation | Result |
|---|---|
| You walk an unclaimed hex | You claim it (and your group, if you're in one) |
| You walk your own/your group's hex | It's refreshed and stays active |
| You walk someone else's hex | **Ownership stays with them.** They get +5 tribute points (once per visitor per hex per day). You get exploration XP |
| Hex in a restricted zone or in your home privacy radius | Ignored |
| Owner hasn't walked a hex for 21 days | Shows as *fading* on the map |
| …for 45 days | Released, so anyone can claim it (admin-configurable) |

Fitness stats (distance, steps, calories, time) and territory are tracked separately, as the spec requires.

**Progression:** Village Founder → Territory Explorer → Kingdom Builder → Empire Ruler → Legendary Emperor. Each level needs XP, territory *and* distance milestones. There are 15 achievements, daily/weekly/special challenges, empire coins, a shop (map themes, frames, titles) and daily upkeep coins for active territory.

**Groups & battles:** one group per player. Members' claims count toward the shared empire, with per-member contribution shares, an activity history and live updates. Leaders can declare 1–14-day group-vs-group battles (territory or distance). Admins can schedule city-wide conquest competitions. Results settle automatically.

## Treasure: Gold, Silver and Bronze coins

| Coin | How it's earned | What it buys |
|---|---|---|
| **Gold** | At coin spots **every Sunday** (00:00–24:00 IST), 5 per spot by default | UPI cash-out, gift coupons, partner offers |
| **Silver** | At coin spots **every two days**, 10 per spot by default | UPI cash-out, gift coupons, partner offers |
| **Bronze** | Watching a rewarded ad (up to 5 a day), plus marches, decrees and land upkeep | In-app only: map themes, frames, titles, partner discounts of **≤ 25 %** |

- **Coin spots** are placed by admins, generated from OpenStreetMap public places (parks, monuments, squares, viewpoints, fountains; private and military places skipped), created from landmarks, or sponsored by partner shops. Each drop has a player limit.
- **Collecting** needs you to be inside the spot's radius *during a march*. The server checks your own recently uploaded GPS points (mock location, teleports, vehicle speed) rather than a coordinate the phone claims. Collected coins stay **pending until that march is verified**, and are voided if it's rejected.
- **Bronze** is credited only by Google's signed server-side verification callback, never by the app.
- Every coin movement is written to an append-only **ledger**. Balances can't go negative.
- **Redemption:**
  - **Cash** requires one-time KYC (name, PAN, UPI ID; one per account) and a minimum account age. It also has minimum and monthly caps. Coins are held until an admin approves, then paid via RazorpayX or manually. Rejected or failed payouts refund the coins.
  - **Partner offers** issue `EW-XXXX-XXXX` codes, which shops can verify.
  - **Gift coupons** come from code pools uploaded by admins.
- All rates and limits are editable in Admin → Territory rules: coin values, drop sizes, ad caps, cash-out minimum/maximum, account age, withholding %.

### Before launching real-money rewards (please read)
- **Google AdMob policy:** rewarded-ad rewards may not be cash, crypto or gift cards. Vouchers for physical items are capped at 25 % of the item's value and must be usable only in your app. That is why Bronze is kept separate and is enforced by a database constraint and API checks. Don't change this.
- **India's Promotion and Regulation of Online Gaming Act, 2025** (Rules in force since 1 May 2026) bans online money games. Players here never pay to play, which is the key difference, but get a lawyer to confirm the classification (and any registration with the Online Gaming Authority) before enabling cash-outs.
- **Tax:** have a CA confirm TDS/withholding on cash rewards and set `withholdingPercent` accordingly. You'll also need PAN records for reporting, which is why KYC collects them.
- **Fraud economics:** real money makes GPS spoofing worth more. Keep cash-out caps modest, review the risk columns before approving, and watch Admin → Suspicious GPS.

## Alliances, war council & rankings
- **Alliances** (groups) have crests, a home district and a rank. Members' claims build one shared empire.
- **War council chat:**
  - Real-time, members only. Players can drop *rally points* at public places, with walking directions.
  - Conquests, joins and wars are announced automatically.
  - Messages can be reported, removed by their author or the leader, and moderated in the admin.
- **Recruiting:** nearby rulers (coarse ~4 km area, never exact positions) can be invited from the War Map. Alliances are discoverable by district.
- **Hall of Fame:** weekly and monthly boards, all computed from verified walks only.
  - **5 KM:** fastest continuous 5 km inside a walk or run, ranked by district, state or India.
  - **District / State / National:** territory or distance rankings. District and state boards can also rank the regions themselves (district vs district, state vs state).

## Design
The app uses a "Dynasty" design system:
- obsidian panels with chamfered gilt frames and ribbon banners
- Cinzel and Rajdhani type
- heraldic crests that each ruler and alliance forges (4 shields × 6 divisions × 10 emblems × 12 tinctures × gold/silver)
- minted coin icons and a resource HUD
- a custom tab bar with the War Map as a raised medallion

The War Map is Mapbox satellite-streets in 3D: globe projection, terrain, a dusk grade, territory as glowing raised walls (yours tallest, edged in gold), your capital marked by your crest, bobbing gold and silver coins, and a live march path. All art is drawn in code (SVG). Commissioned illustration (castles, banners, character portraits) would lift it further.

## Anti-cheat

Everything is re-verified on the server. The phone only uploads raw GPS fixes and step counts. `packages/shared/src/antiCheat.ts` scores each session:

- **mock-location flag** from Android
- **teleport jumps** and **vehicle-speed segments** (those segments are also discarded from distance and territory)
- **average speed** above running pace
- **stride length** inconsistent with the step count, or no steps at all
- **perfectly regular timestamps** or **synthetic paths** (constant accuracy and speed, typical of GPS-spoofing apps)
- non-monotonic or future timestamps, and poor GPS

Score < 30: verified. 30–59: **flagged**, where fitness is credited but territory is held for admin review. ≥ 60: **rejected**. There is also a daily cap on new hexes per player, and contribution rewards are de-duplicated per visitor/hex/day. Raw points are kept 30 days for review, then pruned.

## Privacy & safety

- Location consent is required before any tracking. Background tracking is only on during sessions, or with opt-in auto-detect.
- **Nearby** players and groups are matched on a coarse ~5 km² hex. No coordinates are ever returned.
- **Home privacy zone:** hexes within a chosen radius of the player's home are never claimed or shown as theirs. The home point is never exposed by the API.
- **Restricted zones** (private property, schools, military, railways…) are drawn by admins as GeoJSON. Hexes intersecting them can't be claimed, and existing ones are released.
- In-app copy repeatedly reminds players to stay on public streets, parks and paths.
- Players can delete their account (GPS data included), report players, groups and posts, and file complaints.

## API overview

Auth: `POST /auth/register | login | otp/request | otp/verify | google | refresh | logout`
Player: `GET/PATCH/DELETE /me`, `/me/avatar`, `/me/activity?range=`, `/me/achievements`, `/me/presence`, `/me/push-token`
Sessions: `POST /sessions`, `POST /sessions/:id/points`, `POST /sessions/:id/finish`, `GET /sessions`
Map: `GET /territory?bbox=` (hexes zoomed in, clusters zoomed out), `/territory/cell/:h3`, `/territory/popular`, `/landmarks`, `/nearby`, `/empires/:userId`, `/cities`
Groups: `/groups`, `/groups/:id` (+ `join`, `leave`, `invites`, `logo`, `activity`, `members/:userId`), `/me/invites`, `/invites/:id/accept|decline`
Game: `/battles`, `/challenges`, `/leaderboards/:board?period=&cityId=`, `/shop`
Social: `/users/:id`, `/users/:id/follow`, `/feed`, `/posts`, `/posts/:id/like|comments`, `/notifications`, `/reports`
Admin: `/admin/overview | analytics | cities/stats | users | groups | sessions/suspicious | sessions/:id/review | suspects | reports | challenges | battles | rules | restricted-zones | landmarks | audit`

Treasury: `GET /me/wallet`, `GET /coins/nearby`, `POST /coins/claim`, `POST /ads/bronze/start`, `GET /ads/admob/ssv` (Google callback), `GET/PUT /me/kyc`, `POST /redemptions/cash`, `GET /offers`, `POST /offers/:id/redeem`, `GET /redemptions`, `POST /payouts/razorpay/webhook`
Alliance chat: `GET/POST /groups/:id/messages`, `DELETE /groups/:id/messages/:mid`, `POST /groups/:id/messages/read`, `GET /me/chat-unread`
Rankings: `GET /rankings?board=5k|district|state|national&period=week|month&metric=territory|distance&view=players|regions&scope=…`, `GET /regions`, `GET /regions/locate`
Admin (economy): `/admin/economy | coin-spots | kyc | redemptions/:id/approve|mark_paid|reject | coupons/verify | partners | offers | chat/reported`

Realtime (socket.io, JWT in `auth.token`): `territory:claimed`, `territory:contribution`, `group:activity`, `notification`, `chat:message`, `chat:deleted`.

## Production notes

- Scale horizontally: the API is stateless apart from socket.io. Add `@socket.io/redis-adapter` when running more than one instance. Background jobs use Postgres advisory locks, so only one instance runs each job.
- For very large cities, consider partitioning `territory_cells` by `city_id`, and serving map tiles (e.g. vector tiles via `ST_AsMVT`) instead of per-viewport JSON.
- Apple and Google review background-location use closely. The permission strings in `app.config.ts` explain the purpose. Keep auto-detect opt-in.
