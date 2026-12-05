# ADR 0001 — Stack: Astro 5 (static) + Cloudflare Worker + D1

Ngày: 05/12/2026 · Trạng thái: chấp nhận

## Bối cảnh
Repo trống. Spec đề xuất Astro + TypeScript, Cloudflare Workers Static Assets, D1, Vue islands nếu cần. Yêu cầu: SEO tốt, chi phí thấp, không SPA fallback.

## Quyết định
- **Astro 5.x** (không phải 7.x mới nhất) xuất HTML tĩnh: API content collections ổn định, đủ cho SSG. Có thể nâng cấp sau khi 7.x được kiểm chứng.
- **Không dùng Vue**: form và admin viết bằng TypeScript/JS thuần (bundle ~10 KB), Lighthouse mobile 100. Thêm Vue chỉ khi có tương tác phức tạp.
- **Một Worker** phục vụ static assets (Workers Static Assets, `not_found_handling: 404-page` → 404 thật) và chỉ chạy code cho `/api/*`, `/admin/*` (`run_worker_first`) → trang public không tốn lượt gọi Worker.
- **D1** lưu lead; mỗi môi trường một database. Rate limit cũng dùng D1 (không cần dịch vụ trả phí).
- **Xác thực admin**: Cloudflare Access (khuyến nghị, kiểm JWT issuer/audience/chữ ký/hạn) hoặc mật khẩu PBKDF2 + cookie HMAC HttpOnly/SameSite=Strict + CSRF token. Không cấu hình gì → admin trả 503, không bao giờ mở công khai.
- **Test**: Vitest + Miniflare v4 (Miniflare v5 đi kèm wrangler 4.171 là bản beta với API khác), Playwright với Chrome hệ thống.

## Hệ quả
- Chuyển hướng thêm dấu `/` cuối URL do Cloudflare trả **307** (không phải 301). Link nội bộ và canonical luôn có `/` cuối nên ảnh hưởng SEO không đáng kể.
