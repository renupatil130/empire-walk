import bcrypt from 'bcryptjs';
import { simulateTrack } from '@empire/shared';
import { one, pool, q } from '../db';
import { appendPoints, finishSession } from '../services/sessions';

/**
 * Seeds cities and landmarks, an admin account, and (with --demo) a handful of demo players with
 * simulated walks around Pune so the map has something on it.
 *   ADMIN_EMAIL=you@x.com ADMIN_PASSWORD=... npm run seed -- --demo
 */
const CITIES: [string, string, string, number, number, number, number, number, number][] = [
  // id, name, country, minLng, minLat, maxLng, maxLat, centerLat, centerLng
  ['pune', 'Pune', 'India', 73.74, 18.42, 73.99, 18.64, 18.5204, 73.8567],
  ['mumbai', 'Mumbai', 'India', 72.77, 18.89, 72.99, 19.27, 19.076, 72.8777],
  ['bengaluru', 'Bengaluru', 'India', 77.45, 12.83, 77.78, 13.14, 12.9716, 77.5946],
  ['delhi', 'Delhi', 'India', 76.84, 28.40, 77.35, 28.88, 28.6139, 77.209],
  ['hyderabad', 'Hyderabad', 'India', 78.30, 17.30, 78.62, 17.56, 17.385, 78.4867],
  ['chennai', 'Chennai', 'India', 80.17, 12.95, 80.32, 13.23, 13.0827, 80.2707],
  ['london', 'London', 'United Kingdom', -0.51, 51.28, 0.33, 51.69, 51.5072, -0.1276],
  ['new-york', 'New York', 'United States', -74.26, 40.49, -73.70, 40.92, 40.7128, -74.006],
];

const LANDMARKS = [
  ['Shaniwar Wada', 'Historic Peshwa fortification', 18.5195, 73.8553, 'pune'],
  ['Aga Khan Palace', 'Heritage palace and gardens', 18.5525, 73.9016, 'pune'],
  ['Sarasbaug', 'Public garden and Ganesh temple', 18.5005, 73.8519, 'pune'],
  ['Gateway of India', 'Waterfront monument', 18.922, 72.8347, 'mumbai'],
  ['Cubbon Park', 'Public park in the city centre', 12.9763, 77.5929, 'bengaluru'],
  ['India Gate', 'War memorial on Kartavya Path', 28.6129, 77.2295, 'delhi'],
] as const;

async function main() {
  for (const [id, name, country, x1, y1, x2, y2, cy, cx] of CITIES) {
    await q(
      `INSERT INTO cities (id, name, country, boundary, center)
       VALUES ($1, $2, $3, ST_Multi(ST_MakeEnvelope($4, $5, $6, $7, 4326)), ST_SetSRID(ST_MakePoint($9, $8), 4326)::geography)
       ON CONFLICT (id) DO NOTHING`, [id, name, country, x1, y1, x2, y2, cy, cx]);
  }
  for (const [name, desc, lat, lng, city] of LANDMARKS) {
    const exists = await one(`SELECT 1 FROM landmarks WHERE name = $1`, [name]);
    if (!exists) {
      await q(`INSERT INTO landmarks (name, description, location, city_id) VALUES ($1, $2, ST_SetSRID(ST_MakePoint($4, $3), 4326)::geography, $5)`,
        [name, desc, lat, lng, city]);
    }
  }
  console.log('cities and landmarks ready');

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    await q(
      `INSERT INTO users (email, password_hash, username, empire_name, color, role, location_consent_at)
       VALUES ($1, $2, 'admin', 'Imperial Command', '#FFB800', 'admin', now())
       ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
      [email, await bcrypt.hash(password, 11)]);
    console.log(`admin account ready: ${email}`);
  }

  if (process.argv.includes('--demo')) await seedDemo();
  await pool.end();
}

async function seedDemo() {
  const players = [
    { username: 'deccan_queen', empire: 'Deccan Dominion', color: '#FF2E88', start: { lat: 18.5195, lng: 73.8553 } },
    { username: 'kothrud_king', empire: 'Kothrud Kingdom', color: '#00F0FF', start: { lat: 18.5074, lng: 73.8077 } },
    { username: 'fc_road_runner', empire: 'FC Road Raiders', color: '#39FF14', start: { lat: 18.5246, lng: 73.8412 } },
    { username: 'aundh_ace', empire: 'Aundh Ascendancy', color: '#9D4EDD', start: { lat: 18.5590, lng: 73.8078 } },
  ];
  const hash = await bcrypt.hash('demo-password-123', 11);
  let seed = 7;
  for (const p of players) {
    const u = await one(
      `INSERT INTO users (email, password_hash, username, empire_name, color, city_id, location_consent_at)
       VALUES ($1, $2, $3, $4, $5, 'pune', now()) ON CONFLICT (username) DO UPDATE SET color = EXCLUDED.color RETURNING id`,
      [`${p.username}@demo.empirewalk.app`, hash, p.username, p.empire, p.color]);
    for (let i = 0; i < 3; i++) {
      const pts = simulateTrack({
        start: { lat: p.start.lat + i * 0.002, lng: p.start.lng - i * 0.002 },
        legs: [{ bearing: 90, meters: 700 }, { bearing: 0, meters: 500 }, { bearing: 270, meters: 600 }, { bearing: 180, meters: 400 }],
        speedMps: i === 2 ? 2.8 : 1.4, seed: seed++, startTime: Date.now() - (3 - i) * 3600_000,
      });
      const s = await one(`INSERT INTO activity_sessions (user_id) VALUES ($1) RETURNING id`, [u.id]);
      await appendPoints(s.id, u.id, pts, Math.round(2200 / 0.75));
      await finishSession(s.id, u.id, {});
    }
    console.log(`demo player ${p.username} walked 3 sessions`);
  }
  console.log('demo login password for all demo players: demo-password-123');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
