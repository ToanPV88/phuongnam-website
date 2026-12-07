-- Gói thầu vận chuyển từ mục "Thông báo mời thầu" của Báo Đấu thầu (baodauthau.vn, công khai).
CREATE TABLE IF NOT EXISTS tenders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id TEXT NOT NULL UNIQUE,      -- mã bài trên baodauthau.vn (để không đọc lại)
  url TEXT NOT NULL,
  title TEXT,
  published_at TEXT,
  deadline TEXT,                     -- thời điểm đóng thầu (chữ, như trong bài)
  matched INTEGER NOT NULL DEFAULT 0,-- 1 = có liên quan vận chuyển
  keywords TEXT,
  snippet TEXT,
  found_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','FOLLOW','IGNORED')),
  alerted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_tenders_matched ON tenders(matched, found_at);

-- Trạng thái lịch quét (ví dụ thời điểm quét kế tiếp, chọn ngẫu nhiên).
CREATE TABLE IF NOT EXISTS scan_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
