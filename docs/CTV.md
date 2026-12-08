# Chương trình cộng tác viên (CTV) giới thiệu khách

Duyệt bởi chủ DN 07/12/2026. Trang: `/ctv/` (giới thiệu, bảng thưởng, quy định, điều khoản dữ liệu), `/ctv/tai-khoan/` (đăng ký, đăng nhập, gửi đơn, theo dõi, nhận tiền; noindex). Quản trị: tab **Cộng tác viên** trong `/admin/`.

## Luồng
1. CTV đăng ký: họ tên, SĐT, Zalo, mật khẩu, tích đồng ý xử lý dữ liệu (Turnstile chống bot). Không hỏi CCCD.
2. CTV gửi đơn: SĐT khách, bốc, dỡ, hàng/khối lượng, khi nào cần xe, cách mở lời; bắt buộc tích "đã nói chuyện với khách, khách đồng ý để công ty gọi". Telegram báo ngay (nếu có secret).
3. Nhân viên đổi trạng thái: Đã nhận → Đã báo giá → Đã điều xe → Hoàn thành, hoặc Hủy (bắt buộc chọn lý do, CTV thấy) / Đơn rác.
4. Admin chốt **Hoàn thành**: chọn mức thưởng (hoặc nhập số tiền) → khoản **tạm tính**. Khách trả đủ cước → bấm "Khách đã trả cước" → **được rút**.
5. Có khoản thưởng đầu tiên → CTV mới được nộp CCCD (số + ảnh 2 mặt) và tài khoản; tên chủ TK phải trùng tên CCCD (so khớp bỏ dấu). Admin xem ảnh, bấm Duyệt.
6. Cuối tháng: tab Thanh toán → chọn kỳ → "Tạo danh sách" (chỉ CTV đã duyệt CCCD, được rút ≥ mức tối thiểu) → Xuất Excel (có CCCD, số TK, thuế, thực chuyển) → chuyển khoản → "Đã chuyển".
7. Khách đi thêm chuyến: nút "+ Khách đi thêm chuyến" cộng thưởng chuyến lặp lại (nếu đã bật, trong N tháng).

## Chống rác
- Trùng SĐT/MST: đơn CTV khác hoặc yêu cầu báo giá web trong 30 ngày (trừ đơn rác), khách đã chốt đơn web (WON), khách đã được giới thiệu thành công, danh sách **Khách cũ** do admin nhập → từ chối ngay ở form (thông báo chung, không lộ lý do cụ thể).
- CTV mới (< 3 đơn hoàn thành) tối đa 5 đơn/ngày, sau đó 20 (cấu hình được).
- Tự khóa: ≥ 4 đơn có kết quả và > 50% là rác / không liên lạc được / khách không biết người giới thiệu. Điểm uy tín hiển thị cho CTV.
- Chỉ trả tiền khi chuyến xong và khách đã trả cước. Không tự giới thiệu số của chính mình.

## Tiền và thuế
- Không có mức thưởng mặc định: chủ DN nhập bảng loại xe × tuyến trong "Mức thưởng & cấu hình". Trang /ctv/ ghi "đang cập nhật" khi trống.
- Thuế TNCN: mặc định khấu trừ 10% khi một lần chi ≥ 5.000.000đ (Nghị định 253/2026/NĐ-CP, hiệu lực 01/7/2026; trước đó là 2 triệu theo TT 111/2013). Ngưỡng và thuế suất chỉnh được. Nên hỏi kế toán trước kỳ chi đầu.
- Tiền lưu bằng đồng (số nguyên). Sổ thưởng `ctv_earnings`: PENDING → AVAILABLE → (vào kỳ, payout_id) → PAID; VOID khi hủy.

## Dữ liệu cá nhân (Luật BVDLCN 2025, NĐ 356/2025)
- Số CCCD, số TK, ảnh CCCD mã hóa AES-GCM bằng secret `CTV_DATA_KEY` (workflow deploy tự tạo một lần; **mất/đổi khóa là không đọc lại được**). Chỉ admin xem; mỗi lần xem/xuất ghi `ctv_audit`.
- CTV bấm "Nghỉ làm CTV" hoặc admin "Xóa dữ liệu CCCD" → xóa ngay CCCD, ảnh, số TK.
- Ảnh thu nhỏ trên máy (≤ 1600px JPEG) rồi lưu trong D1 (không dùng R2 để giữ chi phí 0đ).

## Quên mật khẩu
Không có SMS (tốn phí). CTV gọi/nhắn công ty → admin bấm "Cấp lại mật khẩu" trong hồ sơ CTV → gửi mật khẩu tạm qua Zalo.
