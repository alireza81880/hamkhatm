-- HamKhatm D1 Schema (0001_init.sql)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT DEFAULT '',
  username TEXT DEFAULT '',
  photo_url TEXT DEFAULT '',
  allows_write INTEGER NOT NULL DEFAULT 0,
  welcomed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS khatms (
  id TEXT PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK(type IN ('quran30', 'count', 'custom_slots')),
  title TEXT NOT NULL,
  niyat TEXT DEFAULT '',
  description TEXT DEFAULT '',
  target_count INTEGER,
  unit TEXT DEFAULT 'جزء',
  deadline INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'completed', 'closed', 'cancelled')),
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE TABLE IF NOT EXISTS parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  khatm_id TEXT NOT NULL REFERENCES khatms(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'free' CHECK(status IN ('free', 'claimed', 'done')),
  UNIQUE(khatm_id, idx)
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  khatm_id TEXT NOT NULL REFERENCES khatms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  part_id INTEGER UNIQUE REFERENCES parts(id) ON DELETE CASCADE,
  pledged INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'done', 'released')),
  created_at INTEGER NOT NULL,
  done_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_claims_khatm ON claims(khatm_id);
CREATE INDEX IF NOT EXISTS idx_claims_user ON claims(user_id);
CREATE INDEX IF NOT EXISTS idx_khatms_owner ON khatms(owner_id);
CREATE INDEX IF NOT EXISTS idx_khatms_status ON khatms(status);
CREATE INDEX IF NOT EXISTS idx_parts_khatm ON parts(khatm_id);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  khatm_id TEXT NOT NULL REFERENCES khatms(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  meta TEXT DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_khatm ON activity(khatm_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reminders (
  user_id INTEGER NOT NULL REFERENCES users(id),
  khatm_id TEXT NOT NULL REFERENCES khatms(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, khatm_id)
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  khatm_id TEXT NOT NULL REFERENCES khatms(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK(type IN ('quran30', 'count', 'custom_slots')),
  title TEXT NOT NULL,
  unit TEXT NOT NULL,
  target_count INTEGER,
  parts_json TEXT,
  description TEXT DEFAULT ''
);

-- Public aggregate stats rollup (updated by cron or queries)
CREATE TABLE IF NOT EXISTS stats_daily (
  day TEXT PRIMARY KEY,
  completed_count INTEGER NOT NULL DEFAULT 0,
  active_count INTEGER NOT NULL DEFAULT 0,
  contributions_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
