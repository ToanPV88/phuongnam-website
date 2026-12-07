# Thông tin cần chủ doanh nghiệp cung cấp / xác nhận

> Cập nhật: 06/12/2026 (theo phiếu khảo sát chủ DN gửi ngày 06/12/2026). Thông tin thật đã nằm trong `config/company.json` (`demo: false`). Gate production đã qua (06/12/2026). Còn chờ quyền token Cloudflare và `PROD_ADMIN_PASSWORD` để deploy.

## A. Bắt buộc trước khi chạy thật (production)

| # | Thông tin | Điền vào | Trạng thái |
|---|---|---|---|
| A1 | Tên thương hiệu | `brand` | ✅ "Công ty Vận tải Phương Nam" |
| A2 | Tên pháp nhân, mã số thuế | `legalName`, `taxId` | ✅ CÔNG TY TNHH THƯƠNG MẠI DỊCH VỤ ĐẦU TƯ VẬN TẢI PHƯƠNG NAM · MST 0316003575 |
| A3 | Tên miền | `domain`, `SITE_URL` | ✅ vantaiphuongnam.com (mua trên Cloudflare 06/12/2026). Cần thêm quyền Zone cho token (RUNBOOK §4) |
| A4 | Hotline | `phone`, `phone2` | ✅ 096.334.7227 và 096.474.9227 (nên gọi thử từ trang staging) |
| A5 | Số Zalo nhận tin khách | `zalo` | ✅ 0963347227 |
| A6 | Email liên hệ | `email` | ✅ Vantaiphuongnam227@gmail.com |
| A7a | Địa chỉ | `address` | ✅ 03 Đường Huỳnh Thị Hai, P. Trung Mỹ Tây, TP. Hồ Chí Minh |
| A7b | Giờ làm việc | `hours` | ✅ 6:00 – 22:00 (06/12/2026; chưa rõ có làm Chủ nhật/lễ không) |
| A8 | Chính sách bảo mật | `privacy.*` | ✅ Chủ DN duyệt 06/12/2026, lưu dữ liệu 24 tháng (phiên bản v1-2026-12-06) |
| A9 | Duyệt điều kiện dịch vụ (`/dieu-kien-dich-vu/`) | sửa trực tiếp trang | ⏳ Chờ |
| A10 | Cloudflare + GitHub Secrets cho "Deploy staging" | `docs/RUNBOOK.md` §3 | ✅ Staging chạy từ 05/12/2026 |
| A12 | Mật khẩu quản trị production | GitHub Secret `PROD_ADMIN_PASSWORD` | ⏳ Chờ |
| A11 | Danh sách người dùng trang quản trị (tên, vai trò admin/nhân viên) | secret `ADMIN_USERS` | ⏳ Chờ (hiện chỉ có `admin`) |

## B. Thông báo lead mới và đo lường (miễn phí, chủ DN tự đặt, **không gửi trong chat**)

| # | Việc | Đặt ở đâu | Trạng thái |
|---|---|---|---|
| B-N1 | Email báo lead: tạo tài khoản Resend miễn phí bằng Vantaiphuongnam227@gmail.com, tạo API key | GitHub → Settings → Secrets → Actions: `RESEND_API_KEY`, `NOTIFY_EMAIL_TO` = email đã đăng ký Resend | ⏳ Chờ |
| B-N2 | Hoặc/và Telegram: tạo bot bằng @BotFather, lấy chat id | Secrets `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | ⏳ Chờ |
| B-N3 | Báo lead qua Zalo: cần Zalo OA doanh nghiệp đã xác thực + gói Tăng trưởng (2.500.000đ/năm, giá zalo.solutions/oa/pricing xem 06/12/2026) mới mở OpenAPI. Chủ DN quyết định có mua không; miễn phí thì dùng Telegram/email | — | ⏳ Chờ quyết định |
| B-M1 | Google Analytics 4: Measurement ID `G-…` | GitHub → Settings → Variables → Actions: `PUBLIC_GA4_ID` | ⏳ Chờ |
| B-M2 | Facebook Pixel ID (số) | Variable `PUBLIC_FB_PIXEL_ID` | ⏳ Chờ |
| B-M3 | Zalo OA ID (để hiện khung chat Zalo) | Variable `PUBLIC_ZALO_OA_ID` | ⏳ Chờ |
| B-M4 | Google Search Console | Sau khi có tên miền | ⏳ Chờ |

## C. Nên có để nội dung tốt hơn (không chặn kỹ thuật)

| # | Thông tin | Dùng cho |
|---|---|---|
| C1 | Dữ liệu đơn 30–90 ngày gần nhất (ẩn danh): điểm đi/đến, loại hàng, nguyên chuyến/ghép, nguồn khách | Chọn thêm tuyến SEO, viết sâu hơn trang tuyến hiện có |
| C2 | ✅ Tuyến (khảo sát 06/12): HCM nội/ngoại thành, HCM–miền Tây, HCM–miền Trung, HCM–Hà Nội/Hưng Yên/Vĩnh Phúc (2 chiều) → đã xuất bản 10 trang tuyến. Còn cần: thời gian chạy thường gặp, tỉnh miền Trung/miền Tây hay đi nhất | `src/content/routes/*.json` |
| C3 | ✅ Hàng: máy móc, nội thất/gia dụng, hàng khô. Còn cần: có bố trí xe cẩu/xe nâng không, giới hạn tải trọng | Trang dịch vụ máy móc |
| C4 | ✅ Có hóa đơn VAT, có hợp đồng. Còn cần: có hỗ trợ bảo hiểm hàng hóa không | `cargoInsurance` |
| C5 | Thời gian phản hồi báo giá thực tế | `responseTimeClaim` (để trống = không hứa) |
| C6 | 3–5 chuyến hàng thực tế được phép công bố (ảnh thật, không lộ khách/giá) | Trang `/chuyen-hang-thuc-te/` (chưa build) |
| C7 | File logo gốc (AI/SVG/PNG nền trong) | Hiện dùng bản vẽ lại vector |
| C8 | Ảnh chuyến hàng thật (thay ảnh minh họa AI) | `docs/PHOTOS.md` |
| C9 | Đánh giá thật của khách (có đồng ý công bố) | Chưa hiển thị đánh giá nào |

## D. Giả định đang dùng

- Ngân sách marketing ~0đ, mục tiêu khách từ mạng xã hội → ưu tiên kênh miễn phí: SEO, Zalo, Facebook, bài "Kinh nghiệm gửi hàng". Chưa chạy quảng cáo.
- Vĩnh Phúc đã nhập vào Phú Thọ từ 12/6/2025: trang tuyến dùng tên Phú Thọ, có ghi chú tên cũ.

## E. Chương trình cộng tác viên (07/12/2026, xem docs/CTV.md)

| # | Việc | Ở đâu | Trạng thái |
|---|---|---|---|
| E1 | Bảng mức thưởng theo loại xe × tuyến (đồng/chuyến) | Quản trị → Cộng tác viên → Mức thưởng & cấu hình | ⏳ Chờ chủ DN nhập (không đặt sẵn số) |
| E2 | Thưởng chuyến lặp lại cho khách DN (số tiền, số tháng), mức chi tối thiểu, lịch đối soát | Cùng chỗ trên | ⏳ Chờ |
| E3 | Danh sách khách cũ (SĐT, MST) để CTV không nhận làm khách mình | Quản trị → Cộng tác viên → Khách cũ | ⏳ Chờ |
| E4 | Duyệt nội dung trang /ctv/ (quy định, mục thông tin cá nhân) và hỏi kế toán về khấu trừ TNCN | `/ctv/` | ⏳ Chờ |

## Chi phí phát sinh
0đ. Resend (gói miễn phí), Telegram, GA4, Pixel đều miễn phí. Không bật dịch vụ trả phí nào.
