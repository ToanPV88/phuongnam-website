import { describe, it, expect } from 'vitest';
import { parseList, parseArticle, matchTender, robotsAllows, inWindow, nextDelayMs } from '../../worker/tenders';

describe('Báo Đấu thầu', () => {
  it('đọc danh sách bài, bỏ trùng, link tương đối/tuyệt đối', () => {
    const html = `<div><a href="/lien-hiep-htx-thong-bao-moi-thau-post192853.html"><img></a>
      <h3><a href="/lien-hiep-htx-thong-bao-moi-thau-post192853.html" title="x">Liên hiệp HTX Thương mại TP.HCM thông báo mời thầu</a></h3>
      <a href="https://baodauthau.vn/cong-ty-vat-tu-tkv-moi-chao-gia-post200001.html">Công ty CP Vật tư – TKV mời chào giá</a>
      <a href="/chuyen-muc/abc">Mục khác</a>
      <a href="/dau-thau-cung-ung-dich-vu-ve-sinh-y-te-tieu-chi-han-che-canh-tranh-van-tai-dien-post213258.html">Đấu thầu cung ứng dịch vụ vệ sinh y tế: tiêu chí hạn chế cạnh tranh vẫn tái diễn</a></div>`;
    expect(parseList(html)).toEqual([
      { postId: '192853', url: 'https://baodauthau.vn/lien-hiep-htx-thong-bao-moi-thau-post192853.html', title: 'Liên hiệp HTX Thương mại TP.HCM thông báo mời thầu' },
      { postId: '200001', url: 'https://baodauthau.vn/cong-ty-vat-tu-tkv-moi-chao-gia-post200001.html', title: 'Công ty CP Vật tư – TKV mời chào giá' },
    ]);
  });
  it('nhận gói vận chuyển hàng, bỏ gói đưa đón hành khách', () => {
    expect(matchTender('Cung cấp dịch vụ vận chuyển hàng khô từ trung tâm phân phối').matched).toBe(true);
    expect(matchTender('Thuê xe tải chở vật tư năm 2027').keywords).toEqual(['thuê xe', 'xe tải']);
    expect(matchTender('Dịch vụ xe đưa đón cán bộ công nhân viên').matched).toBe(false);
    expect(matchTender('Vận chuyển hành khách tuyến cố định').matched).toBe(false);
    expect(matchTender('Mua sắm máy tính').matched).toBe(false);
    // không bỏ dấu: "vẫn tái diễn" không phải "vận tải"
    expect(matchTender('Tiêu chí hạn chế cạnh tranh vẫn tái diễn').matched).toBe(false);
    expect(matchTender('Văn tài liệu').matched).toBe(false);
    expect(matchTender('Gói thầu VẬN TẢI hàng hóa năm 2027').keywords).toEqual(['vận tải']);
    expect(matchTender('Thuê xe 45 chỗ đưa đón').matched).toBe(false);
  });
  it('đọc bài: tiêu đề, ngày đăng, hạn đóng thầu, đoạn trích', () => {
    const html = `<html><head><meta property="og:title" content="Saigon Co-op thông báo mời thầu"><meta property="article:published_time" content="2026-01-22T15:12:00+07:00"></head>
      <body><article><p>Tên gói thầu: Cung cấp dịch vụ vận chuyển hàng khô từ hệ thống Trung tâm phân phối đến các điểm bán năm 2026.</p>
      <p>Thời điểm đóng thầu: 14 giờ 00, ngày 12/02/2026.</p></article><aside>Tin khác: thuê xe du lịch</aside></body></html>`;
    const a = parseArticle(html);
    expect(a).toMatchObject({ matched: true, title: 'Saigon Co-op thông báo mời thầu', published: '2026-01-22T15:12:00+07:00' });
    expect(a.deadline).toContain('12/02/2026');
    expect(a.snippet).toContain('vận chuyển hàng khô');
  });
  it('robots.txt', () => {
    const r = 'User-agent: *\nDisallow: /admin/\nDisallow: /*?q=\n\nUser-agent: BadBot\nDisallow: /';
    expect(robotsAllows(r, '/thong-bao-moi-thau/')).toBe(true);
    expect(robotsAllows(r, '/admin/x')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /', '/thong-bao-moi-thau/')).toBe(false);
    expect(robotsAllows('User-agent: *\nDisallow: /\nAllow: /thong-bao-moi-thau/', '/thong-bao-moi-thau/')).toBe(true);
    expect(robotsAllows('', '/x')).toBe(true);
  });
  it('khung giờ 7:00–21:00 VN và khoảng chờ 30/45/60 phút', () => {
    expect(inWindow(new Date('2026-12-07T00:00:00Z'))).toBe(true); // 7:00 VN
    expect(inWindow(new Date('2026-12-06T23:45:00Z'))).toBe(false); // 6:45 VN
    expect(inWindow(new Date('2026-12-07T14:00:00Z'))).toBe(true); // 21:00 VN
    expect(inWindow(new Date('2026-12-07T14:15:00Z'))).toBe(false); // 21:15 VN
    expect([0, 0.5, 0.99].map((x) => nextDelayMs(x) / 60000)).toEqual([29, 44, 59]);
  });
});
