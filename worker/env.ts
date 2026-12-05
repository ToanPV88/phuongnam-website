export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT: 'local' | 'staging' | 'production';
  ALLOW_NO_TURNSTILE?: string;
  PRIVACY_NOTICE_VERSION?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** JSON: [{"u":"ten","h":"pbkdf2$100000$saltB64$hashB64","role":"admin"|"staff"}] */
  ADMIN_USERS?: string;
  SESSION_SECRET?: string;
  RATE_LIMIT_SALT?: string;
  /** Số yêu cầu báo giá tối đa / 10 phút / IP (mặc định 5) */
  QUOTE_RATE_LIMIT?: string;
  /** Cloudflare Access (tùy chọn, ưu tiên nếu cấu hình) */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ACCESS_ADMIN_EMAILS?: string;
  /** Webhook thông báo lead mới (không chứa PII), tùy chọn */
  NOTIFY_WEBHOOK_URL?: string;
}
