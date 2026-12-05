# Tiến độ Giai đoạn 01 — Website vận tải toàn quốc

Cập nhật: 05/12/2026 (phiên Claude Code). Phiên sau đọc file này trước.

## Trạng thái backlog

| ID | Việc | Trạng thái | Ghi chú / bằng chứng |
|---|---|---|---|
| W01 | Inspect repo, ADR, input checklist, baseline, plan | ✅ | Repo trống → scaffold mới. `docs/adr/0001-stack.md`, `docs/INPUT_REQUIRED.md`, `docs/BASELINE.md` (mẫu trống, chưa có dữ liệu), `docs/route-evidence.csv` |
| — | Nghiên cứu thị trường, 12 đối thủ, từ khóa, định vị | ✅ | `docs/research/01..04`, `docs/keyword-map.csv` (volume từ Ubersuggest, ô trống = không có nguồn) |
| W02 | Scaffold, config/env, CI | ✅ | Astro 5 + Worker + D1; `.github/workflows/ci.yml` (chưa chạy trên GitHub Actions tới khi PR mở) |
| W03 | Content schemas, route/location model, fixtures | ✅ | `src/content.config.ts`: tuyến `published` thiếu bằng chứng/duyệt → build lỗi. 34 tỉnh mới + tên cũ `src/data/locations.json` |
| W04 | Design system, header/footer/CTA responsive | ✅ | Navy/cam, thanh CTA mobile; test 360/390/768/1440 không tràn ngang |
| W05 | Home, services, about, contact, policies | ✅ (nội dung demo; 5 dịch vụ đã bật theo xác nhận 05/12) | Chính sách bảo mật và điều kiện dịch vụ là **bản nháp chờ duyệt** |
| W06 | Route hub/template, bảng giá nguyên tắc, keyword map | ✅ | Chưa có tuyến thật; 2 tuyến DEMO chỉ hiện khi `SHOW_DRAFTS=true`, noindex, không vào sitemap. `/bang-gia/` không có giá bịa |
| W07 | D1 migrations, API quote, validation/idempotency/Turnstile | ✅ | `migrations/0001_init.sql`, `worker/quotes.ts` |
| W08 | Quote form, trạng thái gửi, prefill, CTA | ✅ | Prefill từ trang tuyến và `?from=&to=` |
| W09 | Admin auth, list/detail/status/CSV, nhập lead hotline/Zalo/referral | ✅ | `/admin/`; mật khẩu PBKDF2 hoặc Cloudflare Access |
| W10 | SEO sitemap/canonical/meta/schema/404 | ✅ | Crawl 0 lỗi; Organization, BreadcrumbList, Service, FAQPage JSON-LD; không có review/rating |
| W11 | GA events, UTM, hướng dẫn GSC | ✅ (chờ ID) | `docs/ANALYTICS-GSC.md`; GA chỉ tải khi có ID và khách đồng ý |
| W12 | QA mobile, a11y, security, performance | ✅ | `docs/QA.md` |
| W13 | Staging deploy | ✅ 05/12/2026 | https://phuongnam-website-staging.toankhmt.workers.dev — workflow Deploy staging pass (D1 tạo, migration, deploy, smoke test: health 200, 404 thật, admin API 401, robots Disallow, POST /api/quotes 201). Tự deploy sau mỗi lần CI pass trên main. Turnstile đang dùng key thử nghiệm |
| W14 | Handover, production | ⏳ Chặn | Cần input mục A trong `INPUT_REQUIRED.md` + phê duyệt |
| W15 | CBM, email, tối ưu nội dung (P1) | ○ | Chỉ làm sau khi được duyệt phạm vi |

## Lệnh và kết quả (chạy thật ngày 05/12/2026)
- `npm run check` → 0 lỗi, 0 cảnh báo (30 file Astro + Worker).
- `npm test` → 4 file, **49/49 pass** (unit + integration Miniflare/D1).
- `npx playwright test` → **72 pass, 8 skip** (skip = test chỉ chạy ở 1 kích thước), 4 kích thước màn hình.
- `node scripts/seo-crawl.mjs` → 16 URL, 0 vấn đề.
- Lighthouse 12 mobile, build production cục bộ (dữ liệu công ty giả lập chỉ để đo, không commit): `/` và `/dich-vu/van-chuyen-nguyen-chuyen/` đều Performance 100, Accessibility 100, Best Practices 100, SEO 100; LCP 0,9 s, CLS 0. Ở staging SEO = 66 là do noindex (đúng thiết kế).
- Production gate: `SITE_ENV=production npm run build` dừng khi thiếu `config/company.json` hoặc còn chuỗi DEMO (đã thử).

## URL đã kiểm tra
Local `http://127.0.0.1:8787`; staging https://phuongnam-website-staging.toankhmt.workers.dev (kiểm qua smoke test trong GitHub Actions; máy làm việc của Claude không truy cập trực tiếp được workers.dev). Chưa có production.

## Chi phí phát sinh
0đ. Không mua hay bật dịch vụ trả phí nào.

## Lỗi/giới hạn còn lại
- Chuyển hướng thêm `/` cuối URL là 307 (mặc định Cloudflare), không phải 301. Link nội bộ đều có `/` nên ít ảnh hưởng.
- Turnstile chưa thử với key thật (test dùng mock; local cho phép bỏ qua bằng `ALLOW_NO_TURNSTILE`, staging/production thì bắt buộc).
- Chưa thử trên điện thoại thật; chưa thử backup/restore D1 thật (T14) vì chưa có staging.
- Trang `/chuyen-hang-thuc-te/` chưa build vì chưa có case thật.

## Bước tiếp theo
1. Chủ doanh nghiệp điền mục A của `docs/INPUT_REQUIRED.md`, gửi dữ liệu đơn hàng (mục B1).
2. Có Cloudflare → deploy staging theo `docs/RUNBOOK.md` §3, test form thật trên điện thoại.
3. Từ dữ liệu đơn hàng: chọn 5–10 tuyến, viết nội dung riêng từng tuyến, bật `publish_status`.
4. Duyệt → production, GA4, GSC.

## 05/12/2026 – Đổi giọng thương hiệu
- Chủ DN quyết định: với khách hàng, công ty là đơn vị vận chuyển (không phải điều phối/môi giới). Đã viết lại toàn bộ nội dung khách thấy: trang chủ, giới thiệu, 5 dịch vụ, tuyến, bảng giá, điều kiện dịch vụ, chính sách bảo mật, header/footer.
- Định vị mới: "nhận tận nơi, báo giá rõ ràng, một người phụ trách, chịu trách nhiệm đến khi giao xong". Vẫn không nêu số lượng xe, không nói "toàn bộ xe của công ty".
- Test chặn từ khóa: `tests/unit/brand-voice.test.ts`. Tài liệu nghiên cứu trong docs/research vẫn giữ mô hình nội bộ (không xuất bản).

## 05/12/2026 – Giao diện theo logo
- Thay giao diện kiểu báo bằng giao diện theo logo "Công ty vận tải Phương Nam": xanh dương (#1f6fd1/#3a8ad8, nền #0a2a57) + xanh lá (#1d8139, #a8dca0), font Be Vietnam Pro (tự host).
- Logo vẽ lại dạng SVG (Logo.astro, TruckMark.astro); file gốc lưu ở src/assets/brand/logo-goc.jpg. Favicon và og-default.png làm lại (ảnh OG cũ còn chữ "điều phối qua nhà xe đối tác").
- Trang chủ: hero ảnh nền + lớp phủ xanh + vệt tốc độ động, dải 4 cam kết, thẻ nổi khi rê chuột, hiện dần khi cuộn (tôn trọng prefers-reduced-motion).
