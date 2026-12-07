-- Chương trình cộng tác viên (CTV) giới thiệu khách. Tiền lưu bằng đồng (số nguyên). Timestamp UTC ISO-8601.
CREATE TABLE IF NOT EXISTS ctv_affiliates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,                 -- mã CTV, ví dụ CTV-7KQ2M
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,                -- +84…
  zalo TEXT,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','LOCKED','CLOSED')),
  lock_reason TEXT,
  session_version INTEGER NOT NULL DEFAULT 1,
  consent_version TEXT,
  consent_at TEXT,
  last_login_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ctv_referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,
  affiliate_id INTEGER NOT NULL REFERENCES ctv_affiliates(id),
  customer_phone TEXT NOT NULL,
  customer_name TEXT,
  customer_tax_id TEXT,
  pickup TEXT NOT NULL,
  dropoff TEXT NOT NULL,
  cargo TEXT NOT NULL,
  vehicle_hint TEXT,
  needed_when TEXT NOT NULL,
  needed_date TEXT,
  intro_note TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','QUOTED','DISPATCHED','COMPLETED','CANCELLED','SPAM')),
  cancel_reason TEXT,
  cancel_note TEXT,
  tier_id INTEGER,
  trip_value_vnd INTEGER,                    -- nội bộ, CTV không thấy
  reward_vnd INTEGER,
  completed_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ctvr_phone ON ctv_referrals(customer_phone, created_at);
CREATE INDEX IF NOT EXISTS idx_ctvr_tax ON ctv_referrals(customer_tax_id);
CREATE INDEX IF NOT EXISTS idx_ctvr_aff ON ctv_referrals(affiliate_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ctvr_status ON ctv_referrals(status, created_at);

CREATE TABLE IF NOT EXISTS ctv_referral_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  referral_id INTEGER NOT NULL REFERENCES ctv_referrals(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  note TEXT,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ctvrh_ref ON ctv_referral_history(referral_id);

-- Sổ thưởng: PENDING = tạm tính (chuyến xong, khách chưa trả cước), AVAILABLE = được rút, PAID = đã chuyển, VOID = hủy.
CREATE TABLE IF NOT EXISTS ctv_earnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES ctv_affiliates(id),
  referral_id INTEGER REFERENCES ctv_referrals(id),
  kind TEXT NOT NULL CHECK (kind IN ('trip','recurring','adjust')),
  amount_vnd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','AVAILABLE','PAID','VOID')),
  note TEXT,
  payout_id INTEGER,
  created_by TEXT,
  created_at TEXT NOT NULL,
  available_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ctve_aff ON ctv_earnings(affiliate_id, status);
CREATE INDEX IF NOT EXISTS idx_ctve_ref ON ctv_earnings(referral_id);

-- Mức thưởng cố định do chủ doanh nghiệp tự nhập (loại xe × tuyến). Không có dữ liệu mặc định.
CREATE TABLE IF NOT EXISTS ctv_reward_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_label TEXT NOT NULL,
  route_label TEXT NOT NULL,
  amount_vnd INTEGER NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ctv_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT
);

-- Khách cũ của công ty: CTV không được giới thiệu lại.
CREATE TABLE IF NOT EXISTS ctv_known_customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE,
  tax_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ctvk_tax ON ctv_known_customers(tax_id);

-- CCCD + tài khoản nhận tiền: chỉ thu khi CTV có khoản thưởng đầu tiên. Số CCCD, số tài khoản và ảnh được mã hóa AES-GCM (khóa CTV_DATA_KEY).
CREATE TABLE IF NOT EXISTS ctv_kyc (
  affiliate_id INTEGER PRIMARY KEY REFERENCES ctv_affiliates(id),
  full_name_on_id TEXT NOT NULL,
  cccd_enc TEXT NOT NULL,
  cccd_last4 TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  bank_account_enc TEXT NOT NULL,
  bank_last4 TEXT NOT NULL,
  account_holder TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','VERIFIED','REJECTED')),
  reject_note TEXT,
  consent_version TEXT,
  consent_at TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  verified_at TEXT,
  verified_by TEXT
);
CREATE TABLE IF NOT EXISTS ctv_kyc_files (
  affiliate_id INTEGER NOT NULL REFERENCES ctv_affiliates(id),
  side TEXT NOT NULL CHECK (side IN ('front','back')),
  mime TEXT NOT NULL,
  data_enc TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (affiliate_id, side)
);

CREATE TABLE IF NOT EXISTS ctv_payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL,                      -- YYYY-MM
  affiliate_id INTEGER NOT NULL REFERENCES ctv_affiliates(id),
  gross_vnd INTEGER NOT NULL,
  pit_vnd INTEGER NOT NULL,
  net_vnd INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PAID','CANCELLED')),
  paid_at TEXT,
  paid_by TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ctvp_period ON ctv_payouts(period);
CREATE INDEX IF NOT EXISTS idx_ctvp_aff ON ctv_payouts(affiliate_id);

CREATE TABLE IF NOT EXISTS ctv_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  affiliate_id INTEGER,
  referral_id INTEGER,
  detail TEXT,
  created_at TEXT NOT NULL
);
