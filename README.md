# Website vận tải hàng hóa liên tỉnh — Giai đoạn 01

Website tạo khách hàng (lead generation) cho mô hình **một đầu mối tiếp nhận, báo giá và điều phối vận chuyển qua mạng lưới nhà xe đối tác**.

- Trang công khai tĩnh (Astro), tối ưu SEO và mobile, Lighthouse mobile 100.
- Form yêu cầu báo giá → Cloudflare Worker (validate, Turnstile, chống gửi trùng, giới hạn tần suất) → D1.
- Trang quản trị `/admin/`: danh sách lead, lọc, đổi trạng thái, ghi chú, nhập lead từ hotline/Zalo/giới thiệu, thống kê nguồn marketing, xuất CSV.
- Programmatic SEO có cổng duyệt cho trang tuyến `/tuyen-van-chuyen/{di}/{den}/`.
- Chi phí hạ tầng dự kiến 0đ/tháng (Cloudflare Workers + D1 gói free, GitHub).

## Bắt đầu nhanh
```bash
npm ci
npm run db:migrate:local
SHOW_DRAFTS=true npm run build
npx wrangler dev     # http://localhost:8787
```
Tạo tài khoản quản trị local: xem `docs/RUNBOOK.md` §1.

## Tài liệu
| File | Nội dung |
|---|---|
| `docs/PROGRESS.md` | Tiến độ, kết quả test, bước tiếp theo |
| `docs/INPUT_REQUIRED.md` | Thông tin chủ doanh nghiệp cần cung cấp |
| `docs/research/` | Thị trường, 12 đối thủ, từ khóa, định vị & cấu trúc |
| `docs/keyword-map.csv` | Bản đồ từ khóa → URL |
| `docs/RUNBOOK.md` | Chạy, deploy, vận hành, sự cố, chi phí |
| `docs/ANALYTICS-GSC.md` | GA4, UTM, Search Console |
| `docs/QA.md` | Báo cáo kiểm thử T01–T17 |
| `docs/adr/` | Quyết định kỹ thuật |

## Thêm một tuyến
Tạo `src/content/routes/<di>__<den>.json` (xem file `.demo.json` mẫu), điền bằng chứng (`evidence`), người duyệt, ngày duyệt, `service_confirmed: true`, `editorial_approved: true`, `publish_status: "published"`. Build sẽ báo lỗi nếu thiếu điều kiện.
