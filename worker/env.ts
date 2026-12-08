export interface Env {
  DB: D1Database;
  /** CSDL D1 riêng cho ảnh/video hoạt động thực tế (tùy chọn; thiếu thì mục ảnh/video tự ẩn) */
  MEDIA_DB?: D1Database;
  /** Hạn mức kho ảnh/video (MB), mặc định 450 */
  MEDIA_QUOTA_MB?: string;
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
  /** Email báo lead mới qua Resend (miễn phí 3.000 email/tháng). Chưa có tên miền: gửi từ onboarding@resend.dev tới email đã đăng ký Resend. */
  RESEND_API_KEY?: string;
  NOTIFY_EMAIL_TO?: string;
  NOTIFY_EMAIL_FROM?: string;
  /** Telegram bot (miễn phí, báo tức thì trên điện thoại) */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  /** URL trang quản trị, để gắn link trong tin Telegram từ lịch quét (không có request nên không biết origin) */
  ADMIN_URL?: string;
  /** Khóa mã hóa CCCD/số tài khoản của cộng tác viên (chuỗi ngẫu nhiên ≥ 32 ký tự). Mất khóa = không đọc lại được dữ liệu đã lưu. */
  CTV_DATA_KEY?: string;
}
