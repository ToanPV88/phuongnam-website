# Nghiên cứu thị trường vận tải hàng hóa Việt Nam (05/12/2026)

> Chỉ ghi số liệu có nguồn công khai. Số liệu nội bộ của công ty: chưa có (xem `docs/BASELINE.md`).

## 1. Quy mô và cơ cấu

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| Khối lượng hàng hóa vận chuyển cả năm 2025 | 3.027,7 triệu tấn, +14,1% so với 2024 | Cục Thống kê, dẫn theo [VnEconomy 07/01/2026](https://vneconomy.vn/buc-tranh-van-tai-viet-nam-2025-tang-truong-manh-ve-luong-phan-hoa-ro-ve-chat.htm) |
| Luân chuyển hàng hóa 2025 | 612,3 tỷ tấn.km, +13,1% | như trên |
| Đường bộ 2025 | 2.275,4 triệu tấn, +14,7% → khoảng **75%** tổng khối lượng (tự tính từ 2 số trên) | như trên |
| Chi phí logistics / GDP | khoảng 16%; mục tiêu chiến lược 2025–2035: 12–15% | [Vietstock 02/09/2026](https://en.vietstock.vn/2026/09/vietnam-logistics-costs-account-for-16-per-cent-of-gdp-38-642262.htm) |
| Số doanh nghiệp logistics | hơn 34.000 | như trên |

## 2. Đặc điểm thị trường liên quan đến mô hình của công ty

1. **Đường bộ áp đảo, tăng trưởng hai chữ số**: khoảng 3/4 hàng hóa đi đường bộ, nhu cầu xe tải liên tỉnh lớn và ổn định. Mô hình điều phối qua nhà xe đối tác (môi giới/forwarder nội địa) đứng giữa rất nhiều chủ hàng nhỏ và rất nhiều nhà xe nhỏ.
2. **Chi phí logistics cao (~16% GDP)**: chủ hàng SME nhạy cảm giá nhưng còn nhạy cảm hơn với **rủi ro** (trễ hẹn, hư hỏng, nhà xe "bỏ hàng", không xuất hóa đơn). Đây là chỗ một đầu mối điều phối có trách nhiệm tạo ra giá trị, không phải "giá rẻ nhất".
3. **Từ khóa tìm kiếm phản ánh thói quen**: người dùng tìm "chành xe", "thuê xe tải chở hàng đi tỉnh", "vận chuyển hàng Bắc Nam", "gửi hàng [tỉnh]". Nhu cầu phân tán theo tuyến và theo tỉnh (xem `03-tu-khoa.md`).
4. **Địa giới hành chính mới từ 12/6/2025 (34 tỉnh/thành)**: nhiều đối thủ vẫn dùng tên 63 tỉnh cũ. Người dùng vẫn tìm bằng tên cũ (Bình Dương, Long An, Bắc Giang...). Website lưu cả tên hiện hành và **bí danh tên cũ** (`src/data/locations.json`) để nội dung đúng pháp lý mà vẫn khớp hành vi tìm kiếm.
5. **Nền tảng công nghệ lớn (Logivan, EcoTruck, Lalamove)** phục vụ doanh nghiệp lớn hoặc giao nội thành bằng app. Khoảng trống: SME cần **người thật** tư vấn, báo giá nhanh qua điện thoại/Zalo, có hóa đơn, có người chịu trách nhiệm cho cả chuyến.

## 3. Phân khúc khách hàng ưu tiên (theo kế hoạch v2, chờ dữ liệu đơn hàng thực tế để xác nhận)

| Phân khúc | Nhu cầu điển hình | Vì sao phù hợp |
|---|---|---|
| Nhà máy/xưởng sản xuất | Giao nguyên chuyến định kỳ đến đại lý/kho khách | Lặp lại, giá trị đơn cao |
| Nhà phân phối, đại lý | Hàng ghép, nhiều điểm giao | Tần suất cao |
| Nội thất, gỗ | Hàng cồng kềnh, cần đóng gói, bốc xếp | Biên tốt nếu điều phối tốt |
| Cơ khí, máy móc | Xe phù hợp tải/kích thước, cẩu | Ít đơn vị làm tốt, khách trả cho sự chắc chắn |
| Bao bì, vật tư | Nguyên chuyến khối lượng lớn | Định kỳ |

## 4. Kết luận cho website

- Website phải **bán sự chắc chắn và một đầu mối chịu trách nhiệm**, không bán "giá rẻ" hay "đội xe hùng hậu".
- Chuyển đổi chính: form báo giá ngắn + gọi/Zalo. Đối thủ gần như không ai có form đủ trường (ngày lấy, kích thước, VAT) → báo giá chậm. Form của ta lấy đủ thông tin để báo giá trong một lần gọi.
- SEO theo **tuyến có thật** + **loại hàng** + **dịch vụ**, dùng tên tỉnh mới kèm tên cũ.
