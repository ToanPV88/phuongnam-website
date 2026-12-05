# Ảnh thực tế trên website

## Nguyên tắc
- Chỉ dùng ảnh **thật** của công ty/chuyến hàng đã thực hiện. Không dùng ảnh mạng, ảnh stock giả làm ảnh thực tế.
- Che hoặc tránh: biển số xe đối tác (nếu chưa được phép), mặt người (nếu chưa đồng ý), logo/tên khách hàng, chứng từ, giá.
- Không chọn ảnh chụp đội xe kiểu "khoe số lượng xe" (website không định vị bằng số xe).
- Ảnh chưa có → staging hiện khung gạch "Vị trí ảnh thực tế"; production **ẩn hẳn**, không chèn ảnh giả.

## Vị trí ảnh (slot) và gợi ý chụp

| Slot | Trang | Gợi ý ảnh | Tỷ lệ |
|---|---|---|---|
| `hero` | Trang chủ (desktop) | Hàng đang được xếp lên xe tại kho/xưởng, hoặc xe đang nhận hàng | Ngang 16:9 |
| `service:van-chuyen-hang-lien-tinh` | Thẻ + trang dịch vụ | Xe đang chạy/đang nhận hàng liên tỉnh | 16:9 |
| `service:van-chuyen-nguyen-chuyen` | | Thùng xe xếp đầy một lô hàng | 16:9 |
| `service:van-chuyen-hang-ghep` | | Nhiều kiện hàng nhỏ khác nhau được xếp gọn trên xe | 16:9 |
| `service:van-chuyen-may-moc` | | Máy móc được cẩu/nâng lên xe, chằng buộc | 16:9 |
| `service:van-chuyen-dinh-ky` | | Hàng pallet tại kho khách quen (đã được phép) | 16:9 |
| `gallery` | Trang chủ, Giới thiệu | 6–9 ảnh: xếp hàng, chằng buộc, phủ bạt, bàn giao, đóng gói | 4:3 |
| `gallery:<slug-dịch-vụ>` | Cuối trang dịch vụ | Ảnh riêng cho từng dịch vụ | 4:3 |
| `about` | Giới thiệu | Văn phòng/bộ phận điều phối, nhân viên làm việc | 16:9 |
| `route:<đi>__<đến>` | Trang tuyến | Ảnh chuyến hàng thực tế của tuyến đó | 16:9 |

Một ảnh có thể gắn nhiều slot.

## Cách thêm ảnh
**Dễ nhất:** gửi ảnh vào thread dự án với Claude, kèm mô tả ngắn (chụp ở đâu, khi nào, đã được phép chưa). Claude sẽ đặt tên, khai báo và đẩy lên; staging tự cập nhật sau khi CI pass.

**Tự làm trên GitHub:**
1. Upload ảnh gốc (JPG/PNG/WebP, ≤ 5 MB) vào `src/assets/photos/` (GitHub → Add file → Upload files). Tên file không dấu, ví dụ `xep-hang-may-cnc-2026-11.jpg`.
2. Thêm một mục vào `src/data/photos.json`:
```json
[
  {
    "file": "xep-hang-may-cnc-2026-11.jpg",
    "slots": ["service:van-chuyen-may-moc", "gallery"],
    "alt": "Máy CNC được cẩu lên xe tải thùng sàn tại xưởng khách",
    "caption": "Vận chuyển máy CNC liên tỉnh",
    "taken_at": "2026-11",
    "permission_confirmed": true
  }
]
```
3. Build tự nén ảnh sang AVIF/WebP nhiều kích thước (trang vẫn nhẹ). Build sẽ **lỗi** nếu khai báo ảnh không tồn tại hoặc thiếu `alt`. Ảnh có `permission_confirmed: false` không bao giờ hiển thị.

## Chi phí
Ảnh nằm trong repo và được phục vụ như static assets của Cloudflare (miễn phí, không giới hạn request). Chưa cần R2. Nếu sau này có hàng trăm ảnh/video, cân nhắc Cloudflare R2 (gói free 10 GB).

## Trạng thái (05/12/2026)
- Đã gắn 10 ảnh do chủ doanh nghiệp cung cấp: hero, 5 dịch vụ, giới thiệu, 8 ảnh trong bộ sưu tập chung.
- Các ảnh này là **ảnh minh họa** (do AI tạo), khai báo `"illustrative": true`. Chủ DN quyết định (05/12) không hiện nhãn "Ảnh minh họa"; bộ sưu tập đổi tiêu đề thành "Quy trình xếp hàng và giao nhận" và không dùng chữ "thực tế".
- Khi có ảnh chụp chuyến hàng thật: thêm file, khai báo không có `illustrative`, đặt lên đầu danh sách slot (ảnh đầu tiên của slot được dùng).
- Component: `<PhotoSlot name="...">`, `<Gallery group="...">` (không dùng prop `slot`, vì Astro coi đó là named slot của layout và bỏ mất phần tử).
