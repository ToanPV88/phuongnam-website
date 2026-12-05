# CLAUDE.md

Website tạo lead cho công ty điều phối vận tải hàng hóa liên tỉnh (môi giới qua nhà xe đối tác). Tiếng Việt. Đặc tả gốc: `02-website-van-tai-spec-claude-code-v2.md` (thư mục dự án), tiến độ: `docs/PROGRESS.md`.

## Quy tắc bắt buộc
- Không bịa giá, thông tin doanh nghiệp, đánh giá, số liệu kinh doanh, số điện thoại, giấy phép. Thiếu thì ghi vào `docs/INPUT_REQUIRED.md` và làm tiếp phần khác.
- Không định vị bằng số lượng xe sở hữu. Không xây sàn vận tải/ERP.
- Tuyến chỉ xuất bản khi `service_confirmed && editorial_approved && reviewer && reviewed_at && evidence && !demo` (schema tự kiểm). Không tạo trang tuyến hàng loạt chỉ đổi địa danh.
- Không gửi PII vào GA4 hay log. Không commit secret (`.dev.vars`, `config/company.json` đã gitignore).
- Không tự deploy production, mua domain, bật dịch vụ trả phí, chạy quảng cáo.
- Địa danh dùng 34 tỉnh/thành mới (từ 12/6/2025) + bí danh tên cũ trong `src/data/locations.json`.

## Lệnh
- `npm run check` · `npm test` · `npm run test:e2e` · `npm run seo:crawl`
- Local: `npm run db:migrate:local && SHOW_DRAFTS=true npm run build && npx wrangler dev`
- Test sau mỗi nhóm chức năng; cập nhật `docs/PROGRESS.md` cuối mỗi phiên.

## Cấu trúc
- `src/` Astro (trang tĩnh), `src/content/{services,routes}` JSON nội dung, `src/lib/quote-validation.ts` + `attribution.ts` dùng chung client/Worker.
- `worker/` API `/api/quotes`, `/api/admin/*`, giao diện `/admin/`.
- `migrations/` D1. `tests/unit|integration|e2e`. `docs/` tài liệu.
