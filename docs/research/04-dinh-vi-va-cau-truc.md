# Định vị thương hiệu và cấu trúc website

## Định vị (đề xuất, chờ chủ doanh nghiệp duyệt)

**Một đầu mối cho mọi chuyến hàng liên tỉnh.** Khách gửi yêu cầu một lần; công ty tìm phương án vận chuyển phù hợp trong mạng lưới nhà xe đối tác, báo giá rõ ràng, theo dõi chuyến và xử lý phát sinh đến khi giao xong.

| Thành phần | Nội dung |
|---|---|
| Khách hàng mục tiêu | Chủ hàng doanh nghiệp/SME có hàng liên tỉnh lặp lại: xưởng, nhà phân phối, nội thất, cơ khí, bao bì |
| Vấn đề của khách | Tự gọi nhiều nhà xe, giá mỗi nơi một kiểu, rủi ro trễ hẹn/hư hỏng/không hóa đơn, không ai chịu trách nhiệm khi có sự cố |
| Lời hứa | Một đầu mối: báo giá, chọn xe phù hợp, theo dõi, xử lý phát sinh |
| Lý do tin (chỉ dùng khi có thật) | Case study có phép, quy trình chọn đối tác, hợp đồng/hóa đơn (nếu xác nhận), người phụ trách có tên |
| Không dùng | Số xe sở hữu, "giá rẻ nhất", số khách/số chuyến/tỷ lệ đúng hẹn chưa đo |
| Giọng văn | Thẳng thắn, cụ thể, chuyên nghiệp; nói rõ việc gì làm được, việc gì không |

Khác biệt so với đối thủ (từ `02-doi-thu.md`): minh bạch phương pháp tính giá thay vì "giá rẻ"; form báo giá đủ thông tin để báo nhanh; trang tuyến có điều kiện phục vụ thật; tên tỉnh theo địa giới mới.

## Cấu trúc website (đã triển khai trong source)

```
/                                   Trang chủ
/dich-vu/                           Danh mục dịch vụ
  /dich-vu/van-chuyen-nguyen-chuyen/
  /dich-vu/van-chuyen-hang-ghep/
  /dich-vu/van-chuyen-hang-lien-tinh/
  /dich-vu/van-chuyen-may-moc/
  /dich-vu/van-chuyen-dinh-ky/
/tuyen-van-chuyen/                  Hub tuyến (chỉ tuyến đã duyệt)
  /tuyen-van-chuyen/{di}/{den}/     Template programmatic SEO có cổng duyệt
/bang-gia/                          Phương pháp tính giá, không bảng giá ảo
/yeu-cau-bao-gia/                   Form đầy đủ (điền sẵn từ trang tuyến)
/gioi-thieu/  /lien-he/  /chuyen-hang-thuc-te/ (draft khi chưa có case)
/chinh-sach-bao-mat/  /dieu-kien-dich-vu/
/admin/                             Quản trị lead (private, noindex)
```

Dịch vụ nào chưa được xác nhận sẽ ở trạng thái `draft` (không build, không vào sitemap) — bật bằng cách sửa `publish_status` trong `src/content/services/*.json`.
