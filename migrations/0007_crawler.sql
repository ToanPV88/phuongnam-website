-- API nhận tin từ crawler (repo freight-data-crawler). Tái dùng bảng có sẵn, không tạo bảng mới:
--   watch_posts   = tin cần xe (crawler ghi thêm cột có cấu trúc), hiện trong tab "Tin cần xe"
--   watch_rejects = tin quảng cáo / không liên quan (giữ 14 ngày, mục "Tin bị loại")
--   scan_runs     = lần chạy crawler (kind = 'crawler')
--   scan_state    = checkpoint từng nguồn (key 'crawler_ckpt:<source_id>') và trạng thái cảnh báo
-- Chỉ ALTER TABLE ADD COLUMN (không mất dữ liệu). Rollback: các cột mới để NULL không ảnh hưởng code cũ.
ALTER TABLE watch_posts ADD COLUMN source_key TEXT;        -- source_id của crawler, NULL = RSS/dán tay
ALTER TABLE watch_posts ADD COLUMN external_id TEXT;       -- mã bài ở nguồn
ALTER TABLE watch_posts ADD COLUMN lead_type TEXT;         -- CARGO_REQUEST | VEHICLE_AVAILABLE | TRANSPORT_TENDER | UNKNOWN
ALTER TABLE watch_posts ADD COLUMN flags TEXT;             -- FULL_TRUCK_LOAD,PARTIAL_LOAD,RETURN_TRIP,URGENT,SUSPICIOUS
ALTER TABLE watch_posts ADD COLUMN details TEXT;           -- JSON các trường có cấu trúc (tuyến, hàng, xe, liên hệ…), chỉ trang quản trị đọc
ALTER TABLE watch_posts ADD COLUMN fingerprint TEXT;       -- chống trùng giữa các nguồn
ALTER TABLE watch_posts ADD COLUMN content_hash TEXT;      -- phát hiện bài đã sửa
ALTER TABLE watch_posts ADD COLUMN last_seen_at TEXT;
ALTER TABLE watch_posts ADD COLUMN updated_at TEXT;
ALTER TABLE watch_posts ADD COLUMN expires_at TEXT;
ALTER TABLE watch_posts ADD COLUMN notify_state TEXT;      -- none | pending | sending | sent | failed | unknown | skipped | test
ALTER TABLE watch_posts ADD COLUMN notify_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE watch_posts ADD COLUMN crawler_run TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_watch_posts_ext ON watch_posts(source_key, external_id);
CREATE INDEX IF NOT EXISTS idx_watch_posts_fp ON watch_posts(fingerprint);
CREATE INDEX IF NOT EXISTS idx_watch_posts_notify ON watch_posts(notify_state);

ALTER TABLE scan_runs ADD COLUMN source_key TEXT;
ALTER TABLE scan_runs ADD COLUMN run_ref TEXT;             -- run_id do crawler gửi
ALTER TABLE scan_runs ADD COLUMN status TEXT;              -- running | success | partial | failed | blocked
ALTER TABLE scan_runs ADD COLUMN stats TEXT;               -- JSON số liệu lần chạy
CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_runs_ref ON scan_runs(run_ref);
CREATE INDEX IF NOT EXISTS idx_scan_runs_src ON scan_runs(kind, source_key, id);
