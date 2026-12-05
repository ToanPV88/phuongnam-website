# Thông tin cần chủ doanh nghiệp cung cấp / xác nhận

> Cập nhật: 05/12/2026. Site chạy được ở local/staging với dữ liệu DEMO (có banner cảnh báo). **Build production tự động bị chặn** (`scripts/check-production-gate.mjs`) cho đến khi các mục "Bắt buộc" được điền vào `config/company.json` (sao chép từ `config/company.example.json`).

## A. Bắt buộc trước khi chạy thật (production)

| # | Thông tin | Điền vào | Trạng thái |
|---|---|---|---|
| A1 | Tên thương hiệu hiển thị (hiện tạm "Vận tải Phương Nam (DEMO)" theo tên dự án) | `company.json → brand` | ⏳ Chờ |
| A2 | Tên pháp nhân, mã số thuế | `legalName`, `taxId` | ⏳ Chờ |
| A3 | Tên miền (đã có hay cần mua? Không tự mua) | `domain`, biến `SITE_URL` | ⏳ Chờ |
| A4 | Hotline (số thật, đã thử gọi trên điện thoại) | `phone`, `phoneDisplay` | ⏳ Chờ |
| A5 | Số Zalo nhận tin khách | `zalo` | ⏳ Chờ |
| A6 | Email nhận lead / liên hệ | `email` | ⏳ Chờ |
| A7 | Địa chỉ trụ sở hoặc khu vực hoạt động, giờ làm việc | `address`, `hours` | ⏳ Chờ |
| A8 | Duyệt chính sách bảo mật: người chịu trách nhiệm, thời hạn lưu dữ liệu (đề xuất 24 tháng), email nhận yêu cầu xóa dữ liệu | `privacy.*`, `approved: true` | ⏳ Chờ (bản nháp ở `/chinh-sach-bao-mat/`) |
| A9 | Duyệt điều kiện dịch vụ (`/dieu-kien-dich-vu/`) | sửa trực tiếp trang | ⏳ Chờ |
| A10 | Tài khoản Cloudflare: đã có (05/12/2026). Cần API token + GitHub Secrets để chạy workflow "Deploy staging" | xem `docs/RUNBOOK.md` §3 | ⏳ Đang làm |
| A11 | Danh sách người dùng trang quản trị (tên, vai trò admin/nhân viên) | secret `ADMIN_USERS` | ⏳ Chờ |

## B. Nên có để chọn tuyến, từ khóa và nội dung (không chặn kỹ thuật)

| # | Thông tin | Dùng cho |
|---|---|---|
| B1 | Dữ liệu đơn 30–90 ngày gần nhất (ẩn danh): điểm đi/đến, loại hàng, nguyên chuyến/ghép, giá bán, giá đối tác, nguồn khách, sự cố | `docs/BASELINE.md`, `docs/route-evidence.csv` → chọn 5–10 tuyến SEO và từ khóa nhóm C |
| B2 | ✅ 05/12/2026: chủ doanh nghiệp xác nhận có nhận hàng ghép, máy móc và vận chuyển định kỳ → đã bật cả 5 dịch vụ. Còn cần: máy móc có bố trí được xe cẩu không, giới hạn tải trọng | `src/content/services/*.json` |
| B3 | Loại xe/tải trọng đối tác có thể bố trí đã kiểm tra | Nội dung trang tuyến/dịch vụ |
| B4 | Có xuất hóa đơn VAT? Có ký hợp đồng? Hỗ trợ bảo hiểm hàng hóa? | `vatInvoice`, `contract`, `cargoInsurance` (chỉ hiển thị khi `true`) |
| B5 | Quy trình và thời gian phản hồi thực tế | `responseTimeClaim` (để trống = không hứa hẹn thời gian) |
| B6 | 3–5 chuyến hàng thực tế được phép công bố (ảnh có quyền dùng, không lộ khách/giá) | Trang `/chuyen-hang-thuc-te/` (chưa build vì chưa có dữ liệu) |
| B7 | Logo thật (SVG/PNG) | `logo` | — 05/12: đã nhận logo (ảnh JPG 598px, bị cắt chữ). Site dùng bản vẽ lại dạng vector (src/components/Logo.astro, TruckMark.astro). Nên xin file gốc AI/SVG/PNG nền trong để khớp 100%.
| B10 | Ảnh thực tế (đã được phép, che thông tin nhạy cảm): 1 ảnh hero, 1 ảnh/dịch vụ, 6–9 ảnh giao nhận, 1 ảnh văn phòng/điều phối | Danh sách vị trí và cách thêm: `docs/PHOTOS.md` | — 05/12: đã gắn 10 ảnh minh họa (có nhãn); vẫn cần ảnh chuyến hàng thật.
| B8 | Ngân sách và quyết định chạy Google Ads (GĐ06) | Không tự chi |
| B9 | Kênh nhận thông báo lead mới (Google Chat/Slack/Discord webhook…) | secret `NOTIFY_WEBHOOK_URL` (tùy chọn) |

## C. Quyền truy cập công cụ

| Công cụ | Cần gì | Trạng thái |
|---|---|---|
| GitHub | Repo `ToanPV88/phuongnam-website` | ✅ Đã có |
| Cloudflare | Tài khoản + API token (quyền Workers Scripts, D1, Turnstile) đặt trong GitHub Secrets | ⏳ Chờ |
| Google Analytics 4 | Tạo property, gửi Measurement ID `G-XXXX` | ⏳ Chờ (xem `docs/ANALYTICS-GSC.md`) |
| Google Search Console | Xác minh domain sau khi có tên miền | ⏳ Chờ |

## D. Giả định đang dùng (cần xác nhận)

- Thị trường: toàn quốc, chưa chọn miền. Trí nhớ dự án có ghi giả định "trụ sở phía Nam" nhưng **chưa xác nhận**, nên website chưa ưu tiên từ khóa địa phương.
- Hai tuyến TP.HCM → Hà Nội và TP.HCM → Đà Nẵng chỉ là **bản mẫu DEMO** để minh họa template; không được xuất bản.
