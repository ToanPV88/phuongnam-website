-- Chủ DN (08/12/2026): không lưu tin bị loại nữa để tiết kiệm D1; chỉ giữ số đếm theo lần quét.
DROP TABLE IF EXISTS watch_rejects;
ALTER TABLE scan_runs ADD COLUMN rejected INTEGER NOT NULL DEFAULT 0;
