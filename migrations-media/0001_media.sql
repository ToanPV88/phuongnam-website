-- Ảnh và video hoạt động thực tế (CSDL D1 riêng MEDIA_DB, tách khỏi CSDL lead để ảnh/video không chiếm chỗ của lead).
-- File lưu thành các khúc ≤ 1,5 MB (giới hạn 2 MB/ô của D1). Phần: ảnh = full + thumb, video = video + poster, YouTube = không có file.
CREATE TABLE media_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'youtube')),
  status TEXT NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING', 'VISIBLE', 'HIDDEN')),
  caption TEXT,
  place TEXT,
  taken_at TEXT,
  youtube_id TEXT,
  width INTEGER,
  height INTEGER,
  duration_s REAL,
  bytes INTEGER NOT NULL DEFAULT 0,
  original_bytes INTEGER,
  parts TEXT NOT NULL DEFAULT '{}',
  featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_media_status_sort ON media_items (status, sort_order, id);
CREATE TABLE media_chunks (
  item_id INTEGER NOT NULL,
  part TEXT NOT NULL,
  seq INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (item_id, part, seq)
);
