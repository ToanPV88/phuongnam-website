-- Đếm lượt bấm Gọi / Zalo theo ngày (không lưu IP, không lưu PII).
CREATE TABLE IF NOT EXISTS cta_clicks (
  day TEXT NOT NULL,           -- YYYY-MM-DD giờ Việt Nam
  event TEXT NOT NULL,         -- click_call | click_zalo
  cta_location TEXT NOT NULL,  -- mbar_call, fab_zalo, hero_call...
  path TEXT NOT NULL,          -- trang nơi bấm (không query string)
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, cta_location, path)
);
