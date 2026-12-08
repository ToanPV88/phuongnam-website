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

## 06/12/2026 – Thông tin thật + 6 tính năng
- Thông tin công ty thật từ phiếu khảo sát vào `config/company.json` (nay được commit, không chứa secret): tên pháp nhân, MST, 2 hotline, Zalo, email, địa chỉ. Thêm dịch vụ "nội thành TP.HCM" và "hàng gấp". Banner staging thay banner DEMO.
- (1) Nút Zalo/Gọi nổi (desktop) + thanh dưới (mobile); lượt bấm đếm theo ngày vào D1 `cta_clicks` qua `/api/events` (không IP/PII); xem trong Thống kê của trang quản trị.
- (2) Báo lead mới: email Resend và/hoặc Telegram (kèm SĐT, nội bộ), webhook giữ không PII. Bật bằng GitHub Secrets (xem RUNBOOK §6).
- (3) 10 trang tuyến theo khảo sát: HCM ⇄ Hà Nội, Hưng Yên, Phú Thọ (Vĩnh Phúc cũ), miền Tây, miền Trung. Vùng là "địa điểm" giả trong `src/data/regions.json`, liệt kê tỉnh mới. Không giá, không thời gian chạy. Xóa 2 tuyến demo.
- (4) Mục `/kinh-nghiem/` (collection `posts`, markdown) với 4 bài; trang chủ hiện 3 bài mới.
- (5) GA4, Facebook Pixel, Zalo chat: chỉ tải khi có ID (GitHub Variables `PUBLIC_*`) và khách đồng ý cookie. CSP đã mở cho các domain cần thiết.
- (6) Quản trị: trạng thái tiếng Việt, gọi bằng một chạm, nút "Xuất Excel" (.xlsx tự tạo, ghi audit).
- Sửa `db:migrate:local`. Test: check 0 lỗi, unit/integration, e2e đều qua.
- Còn chờ: giờ làm việc, tên miền, duyệt chính sách bảo mật, secrets Resend/Telegram, ID GA4/Pixel/Zalo (xem INPUT_REQUIRED).
- 06/12/2026: giờ làm việc 6:00 – 22:00 lên site. Báo lead qua Zalo cần OA xác thực + gói Tăng trưởng (2,5 triệu/năm) → chờ chủ DN quyết định.
- 06/12/2026: lấp ảnh trống bằng 10 ảnh có sẵn (2 dịch vụ mới, 10 trang tuyến, bộ ảnh 7 dịch vụ); tiêu đề bộ ảnh minh họa bỏ chữ 'thực tế'. Prompt Gemini cho ảnh riêng: docs/PROMPTS-ANH-GEMINI.md.
- 06/12/2026: tên miền vantaiphuongnam.com (mua trên Cloudflare). Thêm workflow 'Deploy production' (chạy tay), Custom Domain apex + www, Turnstile tự tạo, sửa gate (bỏ nhầm khóa demo). Chờ chủ DN duyệt chính sách bảo mật + quyền Zone cho token + PROD_ADMIN_PASSWORD.
- 06/12/2026: định vị trang chủ 'chuyên tuyến, chuyên hàng, có pháp nhân' (H1 máy móc/nội thất/hàng khô theo tuyến, 4 lý do: MST/VAT/hợp đồng, giờ 6–22, hai chiều Nam⇄Bắc, lấy tận xưởng HCM; mục 'Hàng khó'). Chờ chủ DN trả lời 6 câu (năm hoạt động, thời gian báo giá, bồi thường, cập nhật Zalo, Chủ nhật/lễ, khách đồng ý nêu tên).
- 06/12/2026: form báo giá: chọn tỉnh/thành bằng danh sách (chọn lại được), kèm ô địa chỉ chi tiết; cho phép chở trong cùng tỉnh.

## 06/12/2026 – Tìm khách tự động (xem docs/TIM-KHACH.md)
- (1) **Khách tiềm năng**: GitHub Actions `prospects-weekly.yml` sáng thứ Hai ~6:00 VN tải bản trích OpenStreetMap Việt Nam (Geofabrik), lọc doanh nghiệp có liên hệ công khai, gán tỉnh theo ranh giới, chấm điểm (`src/lib/prospecting.ts`), nạp D1 production (job bỏ qua nếu production chưa có bảng mới), tóm tắt Telegram. Bỏ công ty vận tải. Nhập CSV danh sách riêng trong quản trị.
- (2) **Tin cần xe**: Cron Trigger Worker production (staging không có lịch) 6–22h VN, 2 tiếng/lần, đọc RSS (Google Alerts), chấm điểm ý cần xe + tuyến, báo Telegram tin đúng tuyến, giữ 60 ngày. Ô "Dán tin" cho tin từ nhóm Facebook/Zalo (không quét tự động được: API nhóm đã bị Meta tắt, cào vi phạm điều khoản).
- (3) **Tin soạn sẵn** (`src/lib/outreach.ts`): gọi/Zalo/email cho doanh nghiệp, bình luận/nhắn riêng cho tin cần xe; có câu từ chối, nhắc khung giờ Nghị định 91/2020. Không có nút gửi. "Không liên hệ nữa" xóa SĐT/email, không nạp lại.
- Migration `0003_prospecting.sql`. Test: unit + integration (quét RSS giả, cron, dán tin, CSV, không liên hệ) pass.
- Chưa chạy thật lần quét tuần (máy Claude không tải được Geofabrik) → sau khi chủ DN chạy Deploy production, chạy tay workflow tuần để kiểm.
- 07/12/2026: tăng điểm doanh nghiệp mới (start_date ≤ 24 tháng +12; mới lên bản đồ ≤ 12 tháng, phiên bản 1: +8; CSV có cột Ngày thành lập). Tin soạn sẵn thêm website + MST để khách tự kiểm chứng.
- 07/12/2026: quét gói thầu vận chuyển từ Báo Đấu thầu (muasamcong chặn đọc tự động), 7–21h, cách 30/45/60 phút ngẫu nhiên; tab Gói thầu; migration 0004.

## 07/12/2026 – Chương trình cộng tác viên giới thiệu khách (xem docs/CTV.md)
- Trang `/ctv/` + `/ctv/tai-khoan/` (đăng ký, gửi đơn trên điện thoại, theo dõi trạng thái, tiền tạm tính/được rút/đã nhận, nộp CCCD + tài khoản khi có thưởng đầu tiên, đổi mật khẩu, nghỉ và xóa dữ liệu).
- API `/api/ctv/*` (worker/ctv.ts), quản trị `/api/admin/ctv/*` (worker/ctv-admin.ts) + tab Cộng tác viên. Migration `0005_ctv.sql`.
- Chống rác: trùng SĐT/MST 30 ngày + khách cũ + khách web, 5 đơn/ngày cho CTV mới, tự khóa khi > 50% đơn xấu, chỉ trả khi khách trả cước.
- Thuế TNCN mặc định 10% khi một lần chi ≥ 5 triệu (NĐ 253/2026). CCCD/số TK mã hóa AES-GCM (`CTV_DATA_KEY`, workflow tự tạo).
- Test: `tests/integration/ctv.test.ts` (8 ca), e2e đăng ký + gửi đơn + chặn trùng; check 0 lỗi; SEO crawl 0 vấn đề.
- Chờ chủ DN: nhập bảng thưởng, khách cũ, duyệt nội dung /ctv/ (INPUT_REQUIRED mục E).

## 08/12/2026 – Bản đồ vị trí công ty
- Tọa độ trụ sở do chủ DN gửi: `config/company.json` → `geo` (10.867382, 106.634094).
- `/lien-he/`: Google Maps nhúng (iframe, không cần API key, `loading="lazy"`) + nút "Chỉ đường" / "Mở trong Google Maps"; dòng Địa chỉ và footer có link chỉ đường.
- Schema: có `geo` thì đổi Organization → LocalBusiness kèm `geo` + `hasMap`. CSP `frame-src` thêm `https://www.google.com`.
- Test e2e mới cho bản đồ; check 0 lỗi; unit 93/93.

## 08/12/2026 – Sửa "nhiều tin mà không thấy khách" và gói thầu khớp nhầm
- Tin cần xe: tin RSS bị bộ lọc loại giờ lưu 14 ngày (bảng `watch_rejects`, migration 0006), tab Tin cần xe có mục "Tin bị loại" kèm lý do + nút "Đưa vào danh sách"; "Quét ngay" báo số tin bị loại.
- Tin chào khách tiềm năng (gọi, Zalo, email) viết lại giọng mềm: chưa có đơn vị vận chuyển thì tham khảo, đã có thì lưu làm phương án dự phòng (hàng gấp, mùa cao điểm, tuyến chưa có người chở).
- Gói thầu: so từ khóa trên chữ có dấu theo ranh giới từ (hết khớp "vẫn tái" = "vận tải"); chỉ đọc link dạng thông báo mời thầu/chào giá, bỏ tin tức cột bên; xóa gói khớp nhầm post213258.
- 08/12/2026: staging không còn gửi thông báo lead (Telegram/email): workflow staging không đẩy và tự gỡ 4 secret thông báo, vì smoke test sau mỗi deploy staging làm chủ DN nhận tin "[TEST]". Thử Telegram production bằng workflow chạy tay "Gửi tin thử Telegram".

## 08/12/2026 – Hình ảnh & video hoạt động thực tế
- Trang công khai `/hinh-anh-video/` (menu "Hình ảnh"): Worker chèn sẵn ảnh/video vào trang tĩnh (HTMLRewriter, tốt cho SEO), bấm xem ảnh lớn / phát video trong hộp xem, vuốt trước/sau. Khối "Hình ảnh & video hoạt động thực tế" trên trang chủ (mục đánh dấu "Hiện ở trang chủ", không có thì 6 mục mới nhất; chưa có gì thì ẩn).
- Quản trị: tab "Hình ảnh & video". Chọn nhiều file, ghi chú thích / địa điểm / ngày, bấm "Nén & tải lên". **Nén trên trình duyệt**: ảnh ≤ 1920 px WebP (bỏ EXIF/GPS) + ảnh nhỏ 640 px; video ghi lại 720p ~1,5 Mbps (MP4 nếu trình duyệt hỗ trợ), tối đa 5 phút / 100 MB. Thử thật: ảnh 4000×3000 0,7 MB → 0,08 MB; video 1080p 8 s 8,1 MB → 1,1 MB. Video dài: dán link YouTube. Sửa chú thích, ẩn/hiện, lên trang chủ, sắp xếp ↑↓, xóa hẳn (chỉ tài khoản admin; xóa cả dữ liệu file).
- Lưu trữ: CSDL D1 riêng `MEDIA_DB` (`phuongnam-media-{staging,production}`, migration `migrations-media/`), file chia khúc 1,5 MB, phát lại theo khúc có hỗ trợ Range. Hạn mức 450 MB (gói D1 miễn phí 500 MB/CSDL), đổi bằng biến `MEDIA_QUOTA_MB`. 0đ, không cần bật R2. Cần nhiều chỗ hơn: chuyển sang R2 (10 GB miễn phí, phải bật trong Cloudflare).
- Workflow deploy staging/production tự tạo D1 ảnh/video và chạy migration. CSP thêm `i.ytimg.com`, `www.youtube-nocookie.com`, `media-src 'self' blob:`.
- Sửa menu bị xuống dòng ở 960–1199 px và email ở chân trang tràn ngang 900–1024 px.
- Test: `tests/integration/media.test.ts` (6 ca: khúc, Range, ẩn, xóa, phân quyền, hạn mức, thoát ký tự), e2e thêm `/hinh-anh-video/`; unit/integration 99/99, e2e 93 pass, SEO crawl 0 vấn đề.

## 08/12/2026 – Bỏ lưu tin bị loại
- Chủ DN yêu cầu tiết kiệm D1: migration 0007 xóa bảng `watch_rejects`, thêm cột `scan_runs.rejected`; tab Tin cần xe chỉ hiện số tin bị loại mỗi lần quét. Gỡ API `/api/admin/watch/rejects*` và mục "Tin bị loại".

## 08/12/2026 – API nhận dữ liệu từ crawler (xem docs/CRAWLER.md)
- Repo công khai `freight-data-crawler` (Python) gửi tin vận chuyển qua `/api/internal/crawler/v1/*` (khóa riêng `CRAWLER_API_KEY`). Tin vào tab "Tin cần xe", quảng cáo/không liên quan chỉ đếm (không lưu), báo Telegram bằng bot hiện có theo quy tắc trong docs/CRAWLER.md.
- Migration `0008_crawler.sql` (chỉ thêm cột/index). Tái dùng `watch_posts`, `scan_runs`, `scan_state`, `rate_limits`.
- Staging tự chạy E2E bằng repo crawler sau mỗi deploy. Production cần: đặt secret `CRAWLER_API_KEY` rồi chạy "Deploy production" (chủ DN duyệt).
