-- GĐ01: kho lead. Timestamp lưu UTC dạng ISO-8601.
CREATE TABLE quote_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_ref TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  payload_hash TEXT,
  pickup TEXT NOT NULL,
  dropoff TEXT NOT NULL,
  cargo_type TEXT NOT NULL,
  weight_kg REAL,
  pieces REAL,
  dimensions TEXT,
  load_type TEXT NOT NULL DEFAULT 'chua-ro',
  pickup_date TEXT,
  phone TEXT NOT NULL,
  contact_name TEXT,
  company TEXT,
  vat TEXT NOT NULL DEFAULT 'unknown',
  loading_help TEXT NOT NULL DEFAULT 'unknown',
  multi_drop TEXT NOT NULL DEFAULT 'unknown',
  notes TEXT,
  privacy_notice_version TEXT,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','QUALIFIED','QUOTED','WON','LOST','SPAM')),
  entry_channel TEXT NOT NULL DEFAULT 'web_form' CHECK (entry_channel IN ('web_form','hotline','zalo','referral','email','walk_in','other')),
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer_host TEXT,
  landing_path TEXT,
  acquisition_channel TEXT NOT NULL DEFAULT 'direct_unknown',
  self_reported_source TEXT,
  referred_by TEXT,
  customer_type TEXT NOT NULL DEFAULT 'unknown' CHECK (customer_type IN ('new','returning','unknown')),
  is_test INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_qr_status_created ON quote_requests(status, created_at);
CREATE INDEX idx_qr_created ON quote_requests(created_at);
CREATE INDEX idx_qr_channel_created ON quote_requests(acquisition_channel, created_at);
CREATE INDEX idx_qr_phone ON quote_requests(phone);

CREATE TABLE lead_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_lsh_lead ON lead_status_history(lead_id);

CREATE TABLE lead_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_ln_lead ON lead_notes(lead_id);

CREATE TABLE lead_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER REFERENCES quote_requests(id) ON DELETE SET NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE notification_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  attempted_at TEXT NOT NULL,
  error_code TEXT
);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
