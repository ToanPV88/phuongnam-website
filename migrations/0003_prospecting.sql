-- Tìm khách tự động (nội bộ, chỉ hiện trong trang quản trị).
-- prospects: doanh nghiệp tiềm năng từ dữ liệu công khai (OpenStreetMap) hoặc danh sách chủ DN tự nhập.
CREATE TABLE IF NOT EXISTS prospects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,              -- osm | import
  source_ref TEXT NOT NULL,          -- osm:node/123, import:<hash>
  name TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT 'khac',
  province TEXT,                     -- stable_id trong src/data/locations.json
  address TEXT,
  phone TEXT,
  website TEXT,
  email TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  score_reasons TEXT,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','INTERESTED','NOT_FIT','DO_NOT_CONTACT')),
  note TEXT,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  contacted_at TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (source, source_ref)
);
CREATE INDEX IF NOT EXISTS idx_prospects_score ON prospects(status, score DESC);
CREATE INDEX IF NOT EXISTS idx_prospects_first_seen ON prospects(first_seen);

-- Nguồn tin công khai được theo dõi (RSS/Atom, ví dụ Google Alerts dạng RSS).
CREATE TABLE IF NOT EXISTS watch_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  last_status TEXT,
  created_at TEXT NOT NULL
);

-- Tin "cần xe" tìm được. Chỉ lưu đoạn trích ngắn + link; tự xóa sau 60 ngày.
CREATE TABLE IF NOT EXISTS watch_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER,                 -- NULL = chủ DN tự dán
  url TEXT,
  url_hash TEXT NOT NULL UNIQUE,
  title TEXT,
  snippet TEXT,
  published_at TEXT,
  found_at TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  route TEXT,
  reasons TEXT,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','REPLIED','IGNORED')),
  alerted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_watch_posts_found ON watch_posts(found_at);

CREATE TABLE IF NOT EXISTS scan_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                -- posts | prospects
  started_at TEXT NOT NULL,
  finished_at TEXT,
  checked INTEGER NOT NULL DEFAULT 0,
  found INTEGER NOT NULL DEFAULT 0,
  alerted INTEGER NOT NULL DEFAULT 0,
  error TEXT
);
