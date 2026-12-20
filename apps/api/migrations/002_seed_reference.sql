-- Reference data: territory rules, shop items, default challenges.
INSERT INTO territory_rules (key, value, description) VALUES
  ('fadeAfterDays', 21, 'Days without owner activity before a cell shows as fading'),
  ('releaseAfterDays', 45, 'Days without owner activity before a cell becomes unclaimed again'),
  ('maxNewCellsPerDay', 600, 'Max new cells a user may claim per day'),
  ('activeWindowDays', 7, 'Cells walked within this window earn daily upkeep coins'),
  ('pointRetentionDays', 30, 'Days raw GPS points are kept for fraud review')
ON CONFLICT (key) DO NOTHING;

INSERT INTO shop_items (key, kind, name, description, price_coins, min_level) VALUES
  ('neon_night',     'map_theme',     'Neon Night',      'Default cyber-dark map',                 0,    1),
  ('synthwave',      'map_theme',     'Synthwave',       'Purple-pink retro grid',               250,   1),
  ('emerald_realm',  'map_theme',     'Emerald Realm',   'Deep green fantasy kingdom',           400,   2),
  ('molten_core',    'map_theme',     'Molten Core',     'Lava-orange borders on obsidian',      800,   3),
  ('imperial_gold',  'map_theme',     'Imperial Gold',   'Gold-leaf map reserved for rulers',   2000,   4),
  ('frame_circuit',  'profile_frame', 'Circuit Frame',   'Animated neon circuit avatar ring',    300,   1),
  ('frame_crown',    'profile_frame', 'Crown Frame',     'A crown above your avatar',           1200,   3),
  ('title_wanderer', 'title',         'The Wanderer',    'Profile title',                        150,   1),
  ('title_warlord',  'title',         'Street Warlord',  'Profile title',                        900,   3)
ON CONFLICT (key) DO NOTHING;

INSERT INTO challenges (title, description, period, scope, metric, target, reward_xp, reward_coins, reward_badge) VALUES
  ('Daily March',        'Walk 2 km today',                          'daily',  'user',  'distance_m',            2000,  150,  20, NULL),
  ('Street Scout',       'Claim 3 new territory cells today',        'daily',  'user',  'new_cells',             3,     100,  15, NULL),
  ('Empire Tourist',     'Walk through 5 cells owned by other players', 'daily', 'user', 'foreign_cells_visited', 5,     120,  15, NULL),
  ('Expansion Week',     'Claim 150 new cells this week',            'weekly', 'user',  'new_cells',             150,   800, 120, 'expansionist'),
  ('Iron Legs',          'Walk or run 25 km this week',              'weekly', 'user',  'distance_m',            25000, 900, 150, 'iron_legs'),
  ('Seven-Day Streak',   'Be active 7 days in a row',                'special','user',  'streak_days',           7,     700, 100, 'streak_7'),
  ('Band of Walkers',    'Your group walks 50 km together this week','weekly', 'group', 'group_distance_m',      50000, 600, 100, NULL),
  ('Landmark Hunter',    'Visit 3 landmarks this week',              'weekly', 'user',  'landmarks',             3,     500,  60, 'landmark_hunter');
