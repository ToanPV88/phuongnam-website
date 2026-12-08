# Nhận dữ liệu từ crawler (repo freight-data-crawler)

Repo crawler công khai: https://github.com/toanpv88/freight-data-crawler (khung thu thập + adapter; hợp đồng API công khai ở `docs/api-contract.md` bên đó). Website là nơi duy nhất ghi D1, chống trùng, quyết định và gửi Telegram. Crawler chỉ có một khóa API riêng; không có quyền D1, Cloudflare, Telegram.

## Phân tích hệ thống trước khi làm (08/12/2026)

| Mục | Hiện trạng | Quyết định |
|---|---|---|
| Kiến trúc | Astro tĩnh + 1 Worker (`worker/index.ts`) + D1 `DB` (lead) và `MEDIA_DB` (ảnh/video), môi trường local/staging/production trong `wrangler.jsonc` | Thêm route `/api/internal/crawler/v1/*` vào Worker hiện có, không tạo Worker/D1 mới |
| Bảng tin cần xe | `watch_posts` (tab "Tin cần xe": lọc, trả lời soạn sẵn, trạng thái NEW/REPLIED/IGNORED, tự xóa 60 ngày), (bảng `watch_rejects` đã bỏ ở migration 0007: tin bị loại chỉ đếm trong `scan_runs.rejected`) | Tái dùng: thêm cột có cấu trúc vào `watch_posts`; tin quảng cáo/không liên quan không lưu, chỉ đếm |
| Nguồn/lần quét | `watch_sources` (RSS), `scan_runs` (lịch sử quét), `scan_state` (khóa-giá trị) | Lần chạy crawler = `scan_runs` kind `crawler`; checkpoint + trạng thái cảnh báo = `scan_state`. Không tạo `crawler_*` riêng |
| Khách hàng | `leads` (yêu cầu báo giá), `prospects` (doanh nghiệp tiềm năng) | Không đổi. Tin crawler là tín hiệu để liên hệ, không phải lead đã xác nhận |
| Chấm điểm/phân loại | `src/lib/prospecting.ts` `scorePost` (ý cần xe, đúng tuyến, quảng cáo) | Dùng lại để chấm điểm + đoán loại khi crawler gửi `UNKNOWN`, gắn cờ `SUSPICIOUS` khi giống quảng cáo |
| Chống trùng | `url_hash` UNIQUE (link chuẩn hóa) | Giữ + thêm (`source_key`,`external_id`) UNIQUE + dấu vân tay nội dung 30 ngày + `content_hash` (bài đã sửa) |
| Telegram | `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`, `notify.ts`, `watch.ts telegram()`; staging không có secret (PR 25) | Dùng cùng bot/nhóm. Trạng thái gửi từng tin (`notify_state`), giành quyền gửi bằng UPDATE có điều kiện |
| Xác thực | Admin: phiên cookie PBKDF2 / Cloudflare Access; API công khai: Turnstile + rate limit D1 | Khóa riêng `CRAWLER_API_KEY` (Bearer, so sánh hằng thời gian), rate limit 120/phút dùng bảng `rate_limits` sẵn có |
| Lịch | Cron Worker production: tin cần xe 2h/lần 6–22h, gói thầu 15 phút; GitHub Actions khách tiềm năng hằng tuần | Gắn bảo trì crawler (gửi lại Telegram lỗi, cảnh báo nguồn ngừng/0 tin, dọn lần chạy > 90 ngày) vào cron tin cần xe — không thêm cron (gói Free tối đa 5) |
| Deploy | `deploy-staging.yml` tự chạy sau CI trên main; `deploy-production.yml` chạy tay, chủ DN duyệt | Staging: tự tạo khóa crawler + chạy E2E bằng chính repo crawler. Production: đẩy secret `CRAWLER_API_KEY` nếu có |
| Dashboard | Tab "Tin cần xe" (danh sách, chi tiết, các lần quét) | Hiện nguồn `crawler: <id>`, loại tin, thuộc tính, tuyến/hàng/xe/liên hệ; lần chạy crawler trong "Các lần quét gần đây". Không làm dashboard mới |

## Thay đổi

- `migrations/0008_crawler.sql`: chỉ `ALTER TABLE ADD COLUMN` + index (không xóa/đổi dữ liệu). Rollback: code cũ bỏ qua cột mới; không cần gỡ.
- `worker/crawler-api.ts`: API + gửi Telegram + bảo trì. `worker/index.ts`: route + cron. `worker/env.ts`: biến mới.
- `worker/prospect-api.ts`, `worker/admin-ui.ts`: hiển thị dữ liệu crawler trong tab "Tin cần xe".
- `tests/integration/crawler.test.ts`: 13 test (xác thực, giới hạn, nhập 1/nhiều tin, retry, sửa bài, lỗi một phần lô, thiếu địa điểm/thời điểm, hết hạn, quảng cáo, xe tìm hàng, trùng nhiều nguồn, dry-run, dữ liệu thử không báo + production từ chối, Telegram lỗi/không rõ, lần chạy, checkpoint xung đột, cảnh báo 0 tin).

## Quy tắc báo Telegram

Báo khi: `CARGO_REQUEST`, không cờ `SUSPICIOUS`, có tỉnh đi/đến hoặc nhận ra tuyến, đăng trong `CRAWLER_NOTIFY_MAX_AGE_HOURS` giờ (mặc định 24). Không rõ thời điểm đăng → không báo (trừ khi `CRAWLER_NOTIFY_UNDATED=true`). Nguồn `example*`/`test-*` hoặc `test: true` → không bao giờ báo; production từ chối ghi (trừ dry-run). Telegram lỗi rõ → gửi lại tối đa 3 lần qua cron; hết giờ chờ → `unknown`, không gửi lại.

## Cấu hình

| Ở đâu | Tên | Giá trị |
|---|---|---|
| GitHub Secrets repo website | `CRAWLER_API_KEY` | Chuỗi ngẫu nhiên ≥ 32 ký tự (đổi khóa: "mới,cũ" rồi bỏ cũ). Deploy production đẩy vào Worker |
| GitHub Secrets repo website (tùy chọn) | `STAGING_CRAWLER_API_KEY` | Không đặt thì staging tự tạo khóa mỗi lần deploy, chỉ để chạy E2E |
| GitHub Secrets repo crawler | `FREIGHT_API_KEY` | = `CRAWLER_API_KEY` |
| GitHub Secrets repo crawler | `FREIGHT_API_BASE_URL` | `https://vantaiphuongnam.com` |
| Biến Worker (tùy chọn) | `CRAWLER_NOTIFY_MAX_AGE_HOURS`, `CRAWLER_NOTIFY_UNDATED` | 24 / false |

## D1: dung lượng và chi phí

Mỗi lô: 3 truy vấn đọc (theo id ngoài, link, dấu vân tay; có index) + 1 batch ghi. Tin giữ 60 ngày, tin bị loại không lưu, lần chạy 90 ngày, chỉ lưu nội dung ≤ 1000 ký tự. Trong hạn mức miễn phí của D1 với khối lượng dự kiến (hàng trăm tin/ngày). Theo dõi: Cloudflare → D1 → phuongnam-leads-production → Metrics.

## Kiểm thử đã chạy

- `npm run check`, `npm test` (vitest + Miniflare/D1).
- E2E local: `wrangler dev` + D1 local (migration 0001→0008) + repo crawler (`pytest tests/integration/test_e2e_live.py`, `run --source example`).
- Staging: bước "Kiểm thử E2E crawler" trong `deploy-staging.yml` sau mỗi lần deploy.
