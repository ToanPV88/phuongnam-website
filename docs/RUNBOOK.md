# RUNBOOK — vận hành website

## 1. Chạy local
```bash
npm ci
cp config/company.example.json config/company.json   # tùy chọn, điền thông tin thật
node scripts/hash-password.mjs 'mat-khau-it-nhat-12-ky-tu'   # tạo hash cho ADMIN_USERS
# tạo file .dev.vars (không commit), mỗi dòng một biến:
#   ADMIN_USERS='[{"u":"admin","h":"<hash>","role":"admin"},{"u":"nhanvien","h":"<hash>","role":"staff"}]'
#   SESSION_SECRET=<chuỗi ngẫu nhiên ≥ 32 ký tự>
#   RATE_LIMIT_SALT=<chuỗi ngẫu nhiên>
npm run db:migrate:local
SHOW_DRAFTS=true npm run build && npx wrangler dev    # http://localhost:8787 ; quản trị: /admin/
```
Vai trò `admin`: xem, sửa, xuất CSV, xóa. Vai trò `staff`: xem, sửa, nhập lead; không xuất CSV, không xóa.

## 2. Kiểm thử
| Lệnh | Nội dung |
|---|---|
| `npm test` | Unit + integration (Miniflare + D1): API báo giá, admin, CSV, xác thực |
| `npm run test:e2e` | Playwright ở 360/390/768/1440 px (tự khởi động `wrangler dev` nếu chưa chạy) |
| `npm run seo:crawl` | Crawl title/description/H1/canonical/link/sitemap của site đang chạy |
| `npm run check` | Typecheck Astro + Worker |

## 3. Triển khai staging (cần chủ doanh nghiệp cấp quyền Cloudflare)

**Cách khuyến nghị: GitHub Actions** (secret không đi qua chat hay máy cá nhân).
1. Cloudflare → My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers** → thêm quyền **Account · D1 · Edit** → Account Resources: tài khoản công ty → tạo, copy token.
2. GitHub repo → Settings → Secrets and variables → Actions → New repository secret: `CLOUDFLARE_API_TOKEN` (token trên), `CLOUDFLARE_ACCOUNT_ID` (chuỗi 32 ký tự trong URL dashboard), `STAGING_ADMIN_PASSWORD` (mật khẩu quản trị staging ≥ 12 ký tự).
3. Workflow **Deploy staging** tự chạy sau mỗi lần CI pass trên `main` (hoặc chạy tay: Actions → Deploy staging → Run workflow). Workflow tự tạo D1 `phuongnam-leads-staging`, chạy migration, build (noindex), deploy, đặt secrets và smoke test; URL hiện ở phần Summary.
4. Staging dùng Turnstile **key thử nghiệm chính thức** của Cloudflare (luôn qua) cho tới khi có widget thật: thêm `STAGING_TURNSTILE_SITE_KEY`/`STAGING_TURNSTILE_SECRET_KEY` rồi chạy lại.

**Cách thủ công (wrangler trên máy):**
1. `npx wrangler login` (hoặc biến `CLOUDFLARE_API_TOKEN`).
2. `npx wrangler d1 create phuongnam-leads-staging` → chép `database_id` vào `wrangler.jsonc` (env.staging).
3. Turnstile: tạo widget cho domain staging → `PUBLIC_TURNSTILE_SITE_KEY` (lúc build) và `npx wrangler secret put TURNSTILE_SECRET_KEY --env staging`.
4. Secrets: `ADMIN_USERS`, `SESSION_SECRET`, `RATE_LIMIT_SALT` (tùy chọn `NOTIFY_WEBHOOK_URL`) qua `npx wrangler secret put <TÊN> --env staging`.
5. `npx wrangler d1 migrations apply phuongnam-leads-staging --remote --env staging`
6. `SITE_ENV=staging SITE_URL=https://<staging-url> PUBLIC_TURNSTILE_SITE_KEY=... npm run build:staging && npx wrangler deploy --env staging`
7. Khuyến nghị bật **Cloudflare Access** cho toàn bộ staging và cho `/admin/*` ở production; khi đó đặt `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_ADMIN_EMAILS` (Worker tự kiểm JWT: chữ ký, issuer, audience, hạn).
8. Kiểm tra: `/api/health`, gửi form thử, xem lead trong `/admin/`, `node scripts/seo-crawl.mjs https://<staging-url>`.

## 4. Production: vantaiphuongnam.com (chỉ khi chủ doanh nghiệp duyệt)
Tên miền mua trên Cloudflare (cùng tài khoản) ngày 06/12/2026. Deploy bằng workflow **Deploy production** (chạy tay, gõ `PRODUCTION`).

**Chuẩn bị một lần:**
1. Thêm quyền cho token hiện có (Cloudflare → My Profile → API Tokens → token đang dùng → Edit). Giá trị token không đổi:
   - Account · Turnstile · Edit
   - Zone · Workers Routes · Edit
   - Zone · DNS · Edit
   - Zone · Zone · Read
   - Zone Resources: Include → Specific zone → vantaiphuongnam.com
2. GitHub Secret `PROD_ADMIN_PASSWORD` (≥ 12 ký tự, khác mật khẩu staging).
3. `config/company.json`: `privacy.approved=true`, `retentionMonths`, `version` (chủ DN duyệt). Gate chặn build nếu thiếu.
4. Chuyển www về tên miền chính: Cloudflare → vantaiphuongnam.com → Rules → Redirect Rules → Create from template "Redirect from WWW to Root" → 301 → Deploy.

**Workflow tự làm:** kiểm tra gate → tạo/lấy D1 `phuongnam-leads-production` → tạo/lấy Turnstile widget `phuongnam-production` → migration → build (index được, canonical/sitemap theo https://vantaiphuongnam.com) → deploy kèm Custom Domain cho `vantaiphuongnam.com` và `www` (Cloudflare tự tạo DNS + SSL) → đặt secrets → smoke test (không gửi lead).

**Sau deploy:** gửi 1 yêu cầu báo giá ghi "TEST" từ điện thoại, xem trong `/admin/` và Telegram, rồi xóa. Thêm site vào Google Search Console (Variable `PUBLIC_GSC_VERIFICATION` hoặc xác minh DNS) và gửi sitemap.
- Sao lưu: D1 Time Travel (khôi phục theo thời điểm, gói miễn phí giữ 7 ngày): `npx wrangler d1 time-travel restore phuongnam-leads-production --timestamp=<ISO> --env production`. Không commit file export (chứa dữ liệu khách).
- Rollback code: `npx wrangler rollback --env production`. Không rollback migration làm mất dữ liệu.

## 5. Vận hành hằng ngày
- Mỗi ca kiểm tra `/admin/` (lọc trạng thái NEW). Luồng trạng thái: NEW → CONTACTED → QUALIFIED → QUOTED → WON/LOST; SPAM cho rác.
- Lead từ hotline/Zalo/người giới thiệu: nhập ở tab "+ Nhập lead" để thống kê nguồn đầy đủ.
- Tab "Nguồn marketing": số lead, số đủ điều kiện, số chốt theo kênh tự động (UTM/referrer), kênh tiếp nhận và nguồn khách tự khai. Lọc theo khoảng ngày ở tab Danh sách.
- Xóa dữ liệu theo yêu cầu của khách: admin mở lead → "Xóa vĩnh viễn" (có ghi nhật ký).

## 5b. Tìm khách tự động
- Lịch, nguồn dữ liệu, giới hạn pháp lý: `docs/TIM-KHACH.md`.
- Chạy tay danh sách tuần: GitHub → Actions → "Khách tiềm năng hàng tuần" → Run workflow (cần D1 staging đã có).
- Quét tin cần xe ngay: trang quản trị → Tin cần xe → Quét ngay. Xem log cron: Cloudflare → Workers → phuongnam-website-staging → Logs.

## 6. Sự cố
| Triệu chứng | Kiểm tra |
|---|---|
| Form báo "chưa lưu được" (503) | `npx wrangler tail --env <env>`; D1 có vượt hạn mức free (100k ghi/ngày)? Turnstile secret đúng? |
| Nhiều spam | Turnstile đang bật? Giảm `QUOTE_RATE_LIMIT`; đánh dấu SPAM |
| Không đăng nhập admin được | `ADMIN_USERS` là JSON hợp lệ; `SESSION_SECRET` ≥ 32 ký tự; bị khóa 15 phút sau 10 lần sai |
| Không nhận thông báo | Xem mục thông báo trong chi tiết lead; lead vẫn được lưu dù thông báo lỗi |

## 7. Chi phí ước tính (trang giá chính thức Cloudflare, xem ngày 05/12/2026)
- Workers Free: 100.000 request/ngày cho Worker; request tới static assets miễn phí, không giới hạn; 10 ms CPU mỗi lượt.
- D1 Free: 5 triệu row đọc/ngày, 100.000 row ghi/ngày, 5 GB.
- GitHub private repo + Actions gói free đủ cho CI.
- Dự kiến **0đ/tháng** cho hạ tầng ở quy mô hiện tại (chưa gồm tên miền, email doanh nghiệp, quảng cáo). Kiểm tra lại trang giá trước khi launch.

## 8. Secrets (chỉ tên)
Worker: `TURNSTILE_SECRET_KEY`, `ADMIN_USERS`, `SESSION_SECRET`, `RATE_LIMIT_SALT`, `CTV_DATA_KEY` (workflow deploy tự tạo một lần; đổi là mất CCCD/số TK CTV đã lưu), `NOTIFY_WEBHOOK_URL` (tùy chọn), `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD` / `ACCESS_ADMIN_EMAILS` (tùy chọn).
Build (công khai): `SITE_ENV`, `SITE_URL`, `PUBLIC_TURNSTILE_SITE_KEY`, `PUBLIC_GA4_ID`, `PUBLIC_GSC_VERIFICATION`, `SHOW_DRAFTS` (chỉ local/staging).
CI deploy (khi được duyệt): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.

## 9. Bật thông báo lead mới và đo lường (miễn phí)
Đặt trong GitHub repo → Settings → Secrets and variables → Actions. Không gửi các giá trị này qua chat. Sau khi đặt, chạy lại workflow "Deploy staging" (hoặc merge PR bất kỳ).

**Secrets (bí mật):**
- Email qua Resend: đăng ký resend.com (gói Free) bằng email công ty → API Keys → tạo key. Đặt `RESEND_API_KEY` và `NOTIFY_EMAIL_TO` (chính email đã đăng ký; khi chưa xác minh tên miền, Resend chỉ gửi tới email chủ tài khoản). Có tên miền thì xác minh domain và đặt thêm `NOTIFY_EMAIL_FROM`.
- Telegram: chat với @BotFather → /newbot → lấy token; nhắn bot một tin rồi mở `https://api.telegram.org/bot<TOKEN>/getUpdates` để lấy `chat.id`. Đặt `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.
- Kết quả gửi ghi vào bảng `notification_attempts`. Trên staging tiêu đề có tiền tố [TEST].

**Variables (công khai, gắn vào lúc build):**
- `PUBLIC_GA4_ID` (G-XXXX), `PUBLIC_FB_PIXEL_ID` (dãy số), `PUBLIC_ZALO_OA_ID` (dãy số). Để trống = không tải script. Chỉ tải sau khi khách bấm đồng ý cookie.
