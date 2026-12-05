# Thiết lập Google Analytics 4 và Google Search Console

Website đã cài sẵn mã; chỉ cần ID. **D1 (trang quản trị) là nguồn sự thật cho lead**, GA4 chỉ để phân tích hành vi.

## GA4
1. Chủ doanh nghiệp tạo property GA4 (múi giờ Việt Nam, tiền tệ VND) → Data stream Web → lấy Measurement ID `G-XXXXXXX` và gửi cho Claude, hoặc thêm quyền Editor.
2. Build với `PUBLIC_GA4_ID=G-XXXXXXX`.
3. GA4 chỉ tải **sau khi khách bấm "Đồng ý"** trên banner; không bật Google Signals, không cá nhân hóa quảng cáo; URL gửi lên GA đã bỏ query string, chỉ giữ UTM/gclid.
4. GA4 Admin → Events → đánh dấu `generate_lead` là **Key event**.

| Event | Khi nào | Ghi chú |
|---|---|---|
| `quote_form_start` | Lần đầu focus vào form | Phụ |
| `generate_lead` | API trả 201 (lead mới đã lưu), mỗi mã chỉ 1 lần | **Key event**. Gửi lại (200) không bắn lại |
| `click_call` / `click_zalo` | Bấm link tel:/Zalo, kèm `cta_location` | Không phải cuộc gọi hay lead thật |
| `quote_form_error` | Lỗi, chỉ có `error_type` | Không chứa dữ liệu khách |
| `route_view` | Xem trang tuyến, `route_id` | Phân tích |

Tham số không bao giờ chứa số điện thoại, tên, công ty, ghi chú hay địa chỉ.

## UTM cho quảng cáo, Zalo, Facebook
Chữ thường, không dấu, không chứa thông tin cá nhân. Ví dụ:
- `/?utm_source=google&utm_medium=cpc&utm_campaign=nguyen-chuyen-thang12`
- `/?utm_source=zalo&utm_medium=social&utm_campaign=bai-dang-tuan1`

Phân loại tự động: `paid_search`, `organic_search`, `social`, `paid_social`, `referral`, `email`, `other_campaign`, `direct_unknown`. Lead nhập tay: `offline_hotline`, `offline_zalo`, `referral_offline`, `offline_email`, `offline_walk_in`, `offline_other`. Nguồn khách tự khai lưu riêng, không ghi đè UTM.

## Google Search Console (sau khi có domain production)
1. Thêm property **Domain** → xác minh bằng bản ghi DNS TXT trên Cloudflare (khuyến nghị). Hoặc property URL-prefix + biến `PUBLIC_GSC_VERIFICATION`.
2. Gửi sitemap `https://<domain>/sitemap.xml`.
3. URL Inspection trang chủ → Request indexing.
4. Ghi trạng thái thực vào `docs/PROGRESS.md`; không cam kết thời gian index hay thứ hạng.
