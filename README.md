# Empire Walk — Walk, Run & Conquer

A real-world fitness empire-building game. Every verified step claims hexagonal territory on a live city map. Other players walking through your land keep it yours and pay you tribute. Groups build shared empires and battle for their city.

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
| Google Maps Android key | `GOOGLE_MAPS_ANDROID_KEY` when building the app (iOS uses Apple Maps) |
| Push notifications | EAS project ID in `app.config.ts` → `extra.eas.projectId` |
| Image storage | Uploads go to local disk (`UPLOAD_DIR`). Swap `apps/api/src/uploads.ts` for S3/GCS in production |
| Cities | Seeded as bounding boxes for 8 cities. Replace with real boundary polygons for accurate city rankings |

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

Realtime (socket.io, JWT in `auth.token`): `territory:claimed`, `territory:contribution`, `group:activity`, `notification`.

## Production notes

- Scale horizontally: the API is stateless apart from socket.io. Add `@socket.io/redis-adapter` when running more than one instance. Background jobs use Postgres advisory locks, so only one instance runs each job.
- For very large cities, consider partitioning `territory_cells` by `city_id`, and serving map tiles (e.g. vector tiles via `ST_AsMVT`) instead of per-viewport JSON.
- Apple and Google review background-location use closely. The permission strings in `app.config.ts` explain the purpose. Keep auto-detect opt-in.
