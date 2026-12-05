# Báo cáo QA — 05/12/2026

Môi trường: local (`wrangler dev` + D1 local), Chrome headless. Kết quả là chạy thật; mục chưa chạy ghi rõ.

| ID | Kịch bản | Cách kiểm | Kết quả |
|---|---|---|---|
| T01 | Trang chính desktop/mobile | Playwright 11 trang × 4 kích thước: 200, 1 H1, không tràn ngang, không lỗi console, canonical | ✅ Pass |
| T02 | Form đủ dữ liệu | Integration + E2E: 201, mã `PN-XXXXXXXX`, 1 bản ghi, lịch sử trạng thái | ✅ Pass |
| T03 | Thiếu SĐT/tuyến/loại hàng | Unit + integration (422) + E2E (chặn phía trình duyệt, không gửi request) | ✅ Pass |
| T04 | Gửi lặp, double click, retry | Cùng key → 200 cùng mã; gửi song song không trùng; khác nội dung → 409; E2E double click → 1 lần 201 | ✅ Pass |
| T05 | Turnstile giả/lỗi, rate limit | Token sai → 403; dịch vụ lỗi → 503; staging thiếu secret → 503; >5 yêu cầu/10 phút/IP → 429 | ✅ Pass (mock) — chưa thử key thật |
| T06 | D1 lỗi | Không có bảng → 503, không trả mã, client không bắn `generate_lead` | ✅ Pass |
| T07 | Notification lỗi | Webhook 500 → lead vẫn lưu, `notification_attempts=failed`, payload không có SĐT | ✅ Pass |
| T08 | Admin/API chưa auth | 6 endpoint → 401; trang `/admin/` → chuyển login; cookie giả → 401; chưa cấu hình auth → 503 | ✅ Pass |
| T09 | SQLi/XSS/CSV formula | SQLi lưu như văn bản; admin hiển thị bằng textContent; CSV thêm `'` trước `= + - @` | ✅ Pass |
| T10 | Tuyến draft/URL sai | Draft noindex, không trong sitemap, không build ở production; URL lạ → 404 thật | ✅ Pass |
| T11 | Canonical/sitemap/robots/schema | Crawl 0 lỗi; production: robots cho phép, sitemap đúng domain; staging: Disallow + noindex | ✅ Pass |
| T12 | GA event/UTM | `generate_lead` đúng 1 lần/lead mới; UTM chứa email/SĐT bị loại; GA URL bỏ query | ✅ Pass (chưa có GA ID thật) |
| T13 | Link hotline/Zalo/email | Chỉ hiện khi có số thật trong config; build production thử với số giả lập ra `tel:` đúng | ⏳ Chờ số thật + điện thoại thật |
| T14 | Backup/restore staging, rollback | — | ⏳ Chưa có staging |
| T15 | Không còn demo ở production | Production gate chặn build khi còn demo/thiếu thông tin | ✅ Pass |
| T16 | Lead giới thiệu + Google + hotline | Lead nhập tay lưu `entry_channel`, `referred_by`, nguồn tự khai riêng, không ghi đè UTM lead web; thống kê tách kênh | ✅ Pass |
| T17 | Nội dung năng lực | E2E quét cụm từ cấm ("đội xe", "giá rẻ nhất", "5 sao"...) trên trang chủ và giới thiệu | ✅ Pass |

Bảo mật thêm: CSRF token + kiểm Origin cho thao tác ghi admin; cookie HttpOnly/SameSite=Strict/Secure (HTTPS); khóa đăng nhập 15 phút sau 10 lần sai; CSP chặt cho admin, CSP cho site public qua `public/_headers`; không log PII; honeypot; giới hạn kích thước body 16 KB.

Lighthouse mobile (build production cục bộ): 100/100/100/100 ở `/` và `/dich-vu/van-chuyen-nguyen-chuyen/`.
