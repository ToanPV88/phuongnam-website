-- Tin từ nguồn RSS bị bộ lọc loại (không có ý cần xe / giống quảng cáo nhà xe), giữ 14 ngày
-- để chủ DN xem nguồn đang trả về gì và kéo tin bị loại nhầm vào danh sách.
CREATE TABLE IF NOT EXISTS watch_rejects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER,
  url TEXT NOT NULL,
  url_hash TEXT NOT NULL UNIQUE,
  title TEXT,
  snippet TEXT,
  published_at TEXT,
  found_at TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  route TEXT,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_watch_rejects_found ON watch_rejects(found_at);

-- Gói thầu khớp nhầm do so khớp bỏ dấu ("vẫn tái diễn" → "vận tải"); bài tin tức, không phải mời thầu
DELETE FROM tenders WHERE post_id = '213258';
