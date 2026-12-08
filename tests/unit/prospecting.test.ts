import { describe, it, expect } from 'vitest';
import { findAreas, scorePost, servedRoute, industryOf, scoreProspect, cleanPhone, provinceByName } from '../../src/lib/prospecting';
import { prospectDrafts, postDrafts } from '../../src/lib/outreach';
import { parseFeed, realUrl, canonicalUrl } from '../../worker/watch';
import { parseCsv } from '../../worker/prospect-api';
import { toRows, provincesFrom, toSql, provinceAt } from '../../scripts/prospects/build';

describe('nhận diện địa danh và tuyến', () => {
  it('nhận ra TP.HCM qua tên cũ/quận và Hà Nội', () => {
    expect(findAreas('Cần xe từ Bình Dương ra HN')).toEqual(['hcm', 'ha-noi']);
    expect(findAreas('chở hàng Long Biên về Thủ Đức')).toEqual(['ha-noi', 'hcm']);
    expect(findAreas('Vĩnh Phúc đi Sài Gòn')).toEqual(['phu-tho', 'hcm']);
    expect(findAreas('Cần Thơ - Cà Mau')).toEqual(['mien-tay']);
  });
  it('tuyến phục vụ', () => {
    expect(servedRoute(['hcm', 'ha-noi'])).toBe('TP.HCM → Hà Nội');
    expect(servedRoute(['mien-trung', 'hcm'])).toBe('miền Trung → TP.HCM');
    expect(servedRoute(['hcm'])).toBe('Nội/ngoại thành TP.HCM');
    expect(servedRoute(['ha-noi', 'hung-yen'])).toBeNull();
    expect(servedRoute(['hcm', 'khac:lao-cai'])).toBeNull();
  });
});

describe('chấm điểm tin cần xe', () => {
  it('tin cần xe đúng tuyến → báo', () => {
    const r = scorePost('Cần tìm xe 5 tấn chở máy móc từ KCN Tân Tạo ra Hà Nội ngày mai, ai có xe inbox');
    expect(r.need).toBe(true);
    expect(r.route).toBe('TP.HCM → Hà Nội');
    expect(r.alert).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(85);
  });
  it('quảng cáo của bên vận tải → không báo', () => {
    const r = scorePost('Nhận vận chuyển hàng Sài Gòn đi Hà Nội giá rẻ, xe chiều về, hotline 09xx');
    expect(r.offer).toBe(true);
    expect(r.alert).toBe(false);
  });
  it('cần xe nhưng ngoài tuyến → lưu, không báo', () => {
    const r = scorePost('Cần xe chở hàng từ Hải Phòng đi Lào Cai');
    expect(r.need).toBe(true);
    expect(r.alert).toBe(false);
  });
  it('"từ" không bị hiểu là "tủ"', () => {
    expect(scorePost('cần xe từ HCM').reasons).not.toContain('nêu loại hàng');
  });
});

describe('doanh nghiệp tiềm năng', () => {
  it('phân ngành và bỏ công ty vận tải', () => {
    expect(industryOf('Công ty TNHH Cơ khí Tân Phú')).toBe('may-moc');
    expect(industryOf('Nội thất Hòa Phát')).toBe('noi-that');
    expect(industryOf('Kho X', { building: 'warehouse' })).toBe('phan-phoi');
    expect(industryOf('Công ty TNHH Vận tải ABC')).toBeNull();
    expect(industryOf('ABC Logistics')).toBeNull();
    expect(industryOf('Xưởng Y', { man_made: 'works' })).toBe('san-xuat');
  });
  it('điểm cao cho ngành hợp + đúng khu vực + có liên hệ', () => {
    const hi = scoreProspect({ name: 'Công ty TNHH Nội thất A', industry: 'noi-that', province: 'ho-chi-minh', phone: '0901234567', website: 'https://a.vn' });
    const lo = scoreProspect({ name: 'Cửa hàng B', industry: 'thuong-mai', province: 'lao-cai' });
    expect(hi.score).toBeGreaterThan(70);
    expect(lo.score).toBeLessThan(40);
  });
  it('chuẩn hóa SĐT và tỉnh', () => {
    expect(cleanPhone('+84 28 3812 3456')).toBe('02838123456');
    expect(cleanPhone('abc')).toBeNull();
    expect(provinceByName('Tỉnh Bình Dương')).toBe('ho-chi-minh');
    expect(provinceByName('Thành phố Hà Nội')).toBe('ha-noi');
  });
});

describe('tin soạn sẵn', () => {
  const all = [...prospectDrafts({ name: 'Công ty A', industry: 'may-moc' }), ...postDrafts({ route: 'TP.HCM → Hà Nội' })];
  it('đúng giọng thương hiệu, không giá, có cách từ chối', () => {
    for (const d of all) {
      expect(d.text).not.toMatch(/điều phối|nhà xe đối tác|xe đối tác|môi giới|mạng lưới/i);
      expect(d.text).not.toMatch(/\d[\d.,]*\s?(đồng|đ|vnđ|vnd|nghìn|triệu|k)(?!\p{L})/iu);
      expect(d.text).not.toMatch(/\d+\s*xe\b/);
    }
    expect(all.find((d) => d.channel.startsWith('Zalo'))!.text).toMatch(/nhắn "không"/);
    expect(all.find((d) => d.channel === 'Email')!.text).toMatch(/không muốn nhận thêm/);
    expect(all.find((d) => d.channel === 'Gọi điện')!.when).toMatch(/8:00 – 17:00/);
  });
});

describe('đọc RSS/Atom và CSV', () => {
  const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>1</id><title type="html">Cần &lt;b&gt;xe&lt;/b&gt; chở hàng HCM đi Hà Nội</title>
  <link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://raovat.example.vn/tin/123%3Futm_source%3Dx&amp;ct=ga"/><published>2026-12-06T01:00:00Z</published>
  <content type="html">Cần &lt;b&gt;xe&lt;/b&gt; tải 2 tấn chở nội thất</content></entry></feed>`;
  it('lấy link thật từ Google Alerts và bỏ thẻ HTML', () => {
    const [i] = parseFeed(atom);
    expect(i.title).toBe('Cần xe chở hàng HCM đi Hà Nội');
    expect(i.url).toBe('https://raovat.example.vn/tin/123?utm_source=x');
    expect(canonicalUrl(i.url)).toBe('https://raovat.example.vn/tin/123');
    expect(i.snippet).toContain('nội thất');
  });
  it('RSS 2.0', () => {
    const rss = '<rss><channel><item><title><![CDATA[Tìm xe ghép hàng]]></title><link>https://a.vn/1</link><description>x</description></item></channel></rss>';
    expect(parseFeed(rss)[0]).toMatchObject({ title: 'Tìm xe ghép hàng', url: 'https://a.vn/1' });
    expect(parseFeed('<item><title>x</title><link>javascript:alert(1)</link></item>')).toEqual([]);
    expect(realUrl('https://www.google.com/url?url=https://a.vn/x')).toBe('https://a.vn/x');
  });
  it('CSV có ngoặc kép và chấm phẩy', () => {
    expect(parseCsv('Tên công ty;SĐT\n"Cty A; B";0901\n')).toEqual([['Tên công ty', 'SĐT'], ['Cty A; B', '0901']]);
  });
});

describe('script hàng tuần (OpenStreetMap)', () => {
  const square = (x: number, y: number, d = 1) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
  const bounds = [
    { type: 'Feature' as const, geometry: { type: 'Polygon', coordinates: square(106, 10) }, properties: { admin_level: '4', name: 'Thành phố Hồ Chí Minh' } },
    { type: 'Feature' as const, geometry: { type: 'Polygon', coordinates: square(105, 20.5) }, properties: { admin_level: '4', name: 'Thành phố Hà Nội' } },
  ];
  const pois = [
    { type: 'Feature' as const, geometry: { type: 'Point', coordinates: [106.5, 10.5] }, properties: { '@type': 'node', '@id': '1', name: "Công ty TNHH Nội thất O'Sun", phone: '+84 28 1234 5678', website: 'osun.vn' } },
    { type: 'Feature' as const, geometry: { type: 'Point', coordinates: [105.5, 21] }, properties: { '@type': 'node', '@id': '2', name: 'Cơ khí Hà Nội', craft: 'metal_construction', email: 'a@b.vn' } },
    { type: 'Feature' as const, geometry: { type: 'Point', coordinates: [106.5, 10.5] }, properties: { '@type': 'node', '@id': '3', name: 'Vận tải XYZ', office: 'company', phone: '0901234567' } },
    { type: 'Feature' as const, geometry: { type: 'Point', coordinates: [106.5, 10.5] }, properties: { '@type': 'node', '@id': '4', name: 'Kho không liên hệ', building: 'warehouse' } },
  ];
  it('gán tỉnh, bỏ vận tải và nơi không có liên hệ, tạo SQL an toàn', () => {
    const provs = provincesFrom(bounds);
    expect(provinceAt([106.5, 10.5], provs)).toBe('ho-chi-minh');
    const rows = toRows(pois, provs);
    expect(rows.map((r) => r.name)).toEqual(["Công ty TNHH Nội thất O'Sun", 'Cơ khí Hà Nội']);
    expect(rows[0]).toMatchObject({ province: 'ho-chi-minh', phone: '02812345678', website: 'https://osun.vn', industry: 'noi-that' });
    const sql = toSql(rows, '2026-12-07T00:00:00Z');
    expect(sql).toContain("O''Sun");
    expect(sql).toContain("WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL");
  });
});

describe('ưu tiên doanh nghiệp mới', () => {
  const now = new Date('2026-12-07T00:00:00Z');
  const base = { name: 'Công ty TNHH Nội thất A', industry: 'noi-that', province: 'ho-chi-minh', phone: '0901234567', now };
  it('mới thành lập trong 24 tháng được cộng 12, cũ thì không', () => {
    const old = scoreProspect({ ...base, startDate: '2015' });
    const fresh = scoreProspect({ ...base, startDate: '03/2026' });
    expect(fresh.score - old.score).toBe(12);
    expect(fresh.reasons.join()).toContain('mới thành lập/mới mở từ 03/2026');
  });
  it('mới xuất hiện trên bản đồ (phiên bản 1, trong 12 tháng) được cộng 8', () => {
    const a = scoreProspect({ ...base, mappedAt: '2026-08-01T10:00:00Z', osmVersion: 1 });
    const b = scoreProspect({ ...base, mappedAt: '2026-08-01T10:00:00Z', osmVersion: 3 });
    const c = scoreProspect({ ...base, mappedAt: '2023-08-01T10:00:00Z', osmVersion: 1 });
    expect(a.score - b.score).toBe(8);
    expect(c.score).toBe(b.score);
    // osmium có thể xuất timestamp dạng số giây
    expect(scoreProspect({ ...base, mappedAt: Date.parse('2026-08-01T10:00:00Z') / 1000, osmVersion: 1 }).score).toBe(a.score);
    expect(scoreProspect({ ...base, startDate: 2025 as unknown as string }).score).toBe(b.score + 12);
  });
  it('tin soạn sẵn có cách kiểm chứng công ty', () => {
    const z = prospectDrafts({ name: 'Công ty A', industry: 'khac' }).find((d) => d.channel.startsWith('Zalo'))!;
    expect(z.text).toMatch(/mã số thuế \d+/);
    // giọng mềm: chưa có thì tham khảo, đã có thì lưu làm dự phòng
    for (const d of prospectDrafts({ name: 'Công ty A', industry: 'khac' })) expect(d.text).toMatch(/dự phòng|lưu lại/);
  });
});
