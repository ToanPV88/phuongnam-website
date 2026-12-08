# Tìm khách tự động (nội bộ)

Ba phần, đều nằm trong trang quản trị production https://vantaiphuongnam.com/admin/ (staging không quét để tránh báo trùng). **Hệ thống không bao giờ tự gửi tin cho khách.** Chủ doanh nghiệp đọc, sửa tin soạn sẵn rồi tự gửi.

| Phần | Lấy dữ liệu từ đâu | Khi nào chạy | Xem ở đâu |
|---|---|---|---|
| 1. Khách tiềm năng | Dữ liệu mở OpenStreetMap (bản trích Việt Nam của Geofabrik) + danh sách bạn tự nhập (CSV) | Sáng thứ Hai ~6:00 (GitHub Actions `prospects-weekly.yml`) | Tab **Khách tiềm năng**, tóm tắt qua Telegram |
| 2. Tin cần xe | Nguồn RSS công khai, chủ yếu Google Alerts + tin bạn tự dán | 6, 8, 10, 12, 14, 16, 18, 20, 22 giờ mỗi ngày (Cron Trigger của Worker) | Tab **Tin cần xe**, tin đúng tuyến báo ngay qua Telegram |
| 4. Gói thầu vận chuyển | Mục Thông báo mời thầu của Báo Đấu thầu (baodauthau.vn, công khai) | 7:00–21:00, cách nhau ngẫu nhiên 30/45/60 phút (Cron 15 phút/lần, `worker/tenders.ts`) | Tab **Gói thầu**, báo Telegram khi có gói mới |
| 3. Tin soạn sẵn | Mẫu trong `src/lib/outreach.ts` (giọng: công ty là đơn vị vận chuyển) | Khi mở từng khách/tin | Khung bên phải, nút **Sao chép** |

## Lịch quét chạy thế nào

- **Tin cần xe**: Cloudflare tự gọi Worker theo lịch `0 1,3,5,7,9,11,13,15,23 * * *` (giờ UTC) = 6:00 đến 22:00 giờ Việt Nam, 2 tiếng một lần, 9 lần/ngày. Ban đêm không quét nên không có tin báo lúc ngủ. Gói Workers miễn phí cho 5 lịch mỗi tài khoản, lịch này dùng 1. Nút **Quét ngay** trong tab Tin cần xe chạy cùng logic bất cứ lúc nào.
- **Khách tiềm năng**: GitHub Actions chạy lúc 23:00 UTC Chủ nhật = 6:00 sáng thứ Hai giờ VN (GitHub có thể trễ 5–30 phút). Mỗi lần ~5 phút, trong hạn mức miễn phí 2.000 phút/tháng của repo riêng tư. Chạy tay: GitHub → Actions → "Khách tiềm năng hàng tuần" → Run workflow.
- Đổi giờ: sửa `triggers.crons` trong `wrangler.jsonc` (tin) hoặc `cron` trong `.github/workflows/prospects-weekly.yml` (danh sách). Nhớ đổi giờ VN sang UTC (trừ 7 tiếng).
- Lịch và bảng dữ liệu mới chỉ có hiệu lực trên production sau khi chạy workflow **Deploy production** (chạy tay, chủ DN duyệt). Trước đó, job tuần tự bỏ qua và ghi cảnh báo.
- Chi phí: 0đ. Cả hai đều nằm trong gói miễn phí.

## Gói thầu (Báo Đấu thầu)

- Muasamcong (Hệ thống mạng đấu thầu quốc gia) trả trang lỗi cho trình đọc tự động và ô tìm kiếm có reCAPTCHA → không quét (sẽ phải lách chặn). Báo Đấu thầu là báo chính thức đăng lại thông báo mời thầu, HTML công khai.
- Mỗi lượt: đọc robots.txt (1 lần/ngày, cấm thì dừng), đọc trang danh sách, đọc tối đa 12 bài mới; giữ gói có chữ vận chuyển / vận tải / thuê xe / xe tải / chuyên chở / giao nhận / bốc xếp / logistics, bỏ gói đưa đón/hành khách. Bài đã đọc không đọc lại. Giữ 180 ngày.
- User-Agent ghi rõ là bot của công ty, kèm email liên hệ công khai.
- Chỉ đọc bài có đường dẫn dạng thông báo (thong-bao-moi…, moi-thau, moi-chao-gia, tim-kiem-nha-thau…), bỏ tin tức ở cột bên. Từ khóa so trên chữ có dấu theo ranh giới từ (bỏ dấu từng khớp nhầm "vẫn tái diễn" thành "vận tải").
- Mục này là thông báo doanh nghiệp tự đăng (khoảng 20 bài, chủ yếu dầu khí, điện, vật tư), không phải toàn bộ gói thầu nhà nước. Gói vận chuyển rất ít, nhiều tuần không có gói nào.

## Chấm điểm

**Doanh nghiệp (0–100)**: ngành hợp với loại hàng công ty chở (máy móc, nội thất/gia dụng, sản xuất, phân phối: 28–30 điểm; vật tư 20; thương mại chung 12) + ở TP.HCM 25 / ở khu vực công ty chạy (miền Tây, miền Trung, Hà Nội, Hưng Yên, Phú Thọ) 20 / tỉnh khác 5 + có SĐT 10, website 8, email 5 + là công ty 5 + **doanh nghiệp mới**: thành lập/mở trong 24 tháng (thẻ `start_date` trên OpenStreetMap hoặc cột "Ngày thành lập" khi nhập CSV) 12, hoặc nếu không có ngày thành lập mà mới được thêm lên bản đồ trong 12 tháng và chưa ai sửa (phiên bản 1) 8. Điểm tối đa 95. Doanh nghiệp mới thường chưa có đơn vị vận chuyển quen nên dễ nhận lời hơn. Chỉ lưu nơi đạt từ 40 điểm và có ít nhất một kênh liên hệ công khai. Bỏ công ty vận tải, giao nhận, logistics.

**Tin cần xe (0–100)**: có ý cần xe ("cần xe", "tìm xe", "ai có xe", "thuê xe tải"…) 40 + đúng tuyến công ty chạy 35 + nêu loại hàng/khối lượng 10 + cần gấp 10; trừ 50 nếu giống quảng cáo của bên vận tải ("nhận vận chuyển", "xe chiều về", "giá rẻ"…). Báo Telegram khi có ý cần xe, đúng tuyến, không phải quảng cáo và từ 70 điểm. Tin được giữ 60 ngày rồi tự xóa. Tin bị loại (không có ý cần xe, giống quảng cáo bên vận tải, điểm thấp) được lưu 14 ngày ở mục **Tin bị loại** để xem nguồn trả về gì và kéo tin loại nhầm vào danh sách.

## Thêm nguồn Google Alerts (miễn phí)

1. Vào https://www.google.com/alerts bằng tài khoản Google của công ty.
2. Gõ cụm từ, ví dụ: `"cần xe" "Hà Nội" "Sài Gòn"`, `"tìm xe" chở hàng "miền Tây"`, `"cần xe tải" "Bình Dương"`, `"cần chành xe" "Đà Nẵng"`.
3. Bấm **Hiển thị tùy chọn** → Tần suất: *Khi có kết quả*; Ngôn ngữ: *Tiếng Việt*; Khu vực: *Việt Nam*; **Gửi tới: Nguồn cấp RSS** → Tạo.
4. Bấm biểu tượng RSS cạnh thông báo, sao chép link (bắt đầu bằng `https://www.google.com/alerts/feeds/...`).
5. Trang quản trị → Tin cần xe → Nguồn đang theo dõi → dán link → Thêm nguồn. Tối đa 20 nguồn.

Có thể thêm RSS của diễn đàn/trang rao vặt nếu trang đó tự cung cấp RSS và cho phép đọc.

## Giới hạn cần biết (nói thật)

- **Nhóm Facebook, Zalo**: không quét được. Meta đã tắt API đọc bài trong nhóm (Graph API v19, 2024); tự động cào trang Facebook vi phạm điều khoản và dễ bị khóa tài khoản. Cách làm được: tham gia nhóm, bật thông báo, thấy tin thì dán vào ô **Dán tin** để chấm điểm và lấy câu trả lời soạn sẵn.
- **Google Alerts** chủ yếu bắt trang web và báo, ít bắt bài đăng mạng xã hội. Kỳ vọng vài tin/tuần, không phải hàng chục tin/ngày.
- **OpenStreetMap** ở Việt Nam chưa đầy đủ: nhiều nhà máy chưa có SĐT/website trên bản đồ. Danh sách là điểm khởi đầu; danh sách tự nhập (khách cũ giới thiệu, danh bạ KCN, hội chợ) thường tốt hơn.
- Không dùng trang tra cứu doanh nghiệp (masothue, cổng đăng ký kinh doanh…) để cào tự động: điều khoản các trang này không cho phép và thông tin người đại diện là dữ liệu cá nhân.
- Không dùng Overpass API công cộng: chính sách của máy chủ không cho dùng thương mại. Vì vậy tải bản trích Geofabrik mỗi tuần một lần.

## Quy định pháp lý (tóm tắt, không thay tư vấn luật sư)

- **Nghị định 91/2020/NĐ-CP (chống tin nhắn rác, cuộc gọi rác)**: gọi quảng cáo chỉ 8:00–17:00, tối đa 1 cuộc/24 giờ/số; nhắn quảng cáo 7:00–22:00; người nhận từ chối thì phải dừng ngay. Gọi/nhắn quảng cáo tới số chưa đồng ý có thể bị phạt. Vì vậy: mỗi nơi liên hệ **một lần**, có câu cho phép từ chối, ai từ chối thì bấm **Không liên hệ nữa** (hệ thống xóa SĐT/email và không nạp lại).
- **Dữ liệu cá nhân (Nghị định 13/2023, Luật Bảo vệ dữ liệu cá nhân 2025)**: chỉ lưu thông tin liên hệ công khai của **doanh nghiệp** (tên, SĐT tổng đài/cửa hàng, website, email chung). Không lưu tên/SĐT cá nhân người đại diện. Tin cần xe chỉ lưu đoạn trích ngắn + link, tự xóa sau 60 ngày. Dữ liệu chỉ ở trang quản trị (có đăng nhập), không đưa vào GA4.
- **Trả lời người đăng tin cần xe**: họ đã hỏi công khai nên trả lời một lần là hợp lý; vẫn theo nội quy của nhóm/trang.
- Ghi công nguồn dữ liệu: "© OpenStreetMap contributors" (giấy phép ODbL), đã hiện trong tab Khách tiềm năng.

## Kỹ thuật

- Bảng D1 (`migrations/0003_prospecting.sql`): `prospects`, `watch_sources`, `watch_posts`, `scan_runs`.
- Worker: `worker/watch.ts` (đọc RSS, chấm điểm, Telegram), `worker/prospect-api.ts` (API quản trị), `scheduled()` trong `worker/index.ts`.
- Dùng chung: `src/lib/prospecting.ts` (địa danh, chấm điểm), `src/lib/outreach.ts` (tin soạn sẵn).
- Script tuần: `scripts/prospects/build.ts` (đóng gói bằng esbuild trong workflow).
- Telegram dùng chung `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (GitHub Secrets). Chưa đặt thì vẫn quét, chỉ không báo.
- Giới hạn gói miễn phí: Worker được 10 ms CPU và 50 yêu cầu ra ngoài mỗi lần chạy → tối đa 20 nguồn RSS, mỗi nguồn đọc 50 tin.
