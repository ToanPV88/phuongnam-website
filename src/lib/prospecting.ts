// Tìm khách tự động: nhận diện địa danh, chấm điểm tin "cần xe" và chấm điểm doanh nghiệp tiềm năng.
// Dùng chung cho Worker (quét tin), script hàng tuần (scripts/prospects) và test. Chỉ chạy nội bộ, không hiện trên site.
import locations from '../data/locations.json';
import regions from '../data/regions.json';

/** Chữ thường, bỏ dấu, đ→d, chỉ giữ chữ/số, cách nhau một khoảng trắng, có khoảng trắng hai đầu. */
export function norm(s: string): string {
  const t = (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  return ` ${t} `;
}

// ---------- Địa danh và khu vực công ty phục vụ ----------
export type Area = 'hcm' | 'mien-tay' | 'mien-trung' | 'ha-noi' | 'hung-yen' | 'phu-tho' | string;
export const SERVED_AREAS: Record<string, string> = {
  hcm: 'TP.HCM', 'mien-tay': 'miền Tây', 'mien-trung': 'miền Trung', 'ha-noi': 'Hà Nội', 'hung-yen': 'Hưng Yên', 'phu-tho': 'Phú Thọ',
};
type Loc = { stable_id: string; current_name: string; merged_from: string[]; aliases: string[] };
type Region = { stable_id: string; provinces: string[]; aliases: string[] };
const REGIONS = regions as Region[];

/** Tỉnh (stable_id) → khu vực. Tỉnh ngoài tuyến trả 'khac:<id>'. */
export function areaOfProvince(id: string): Area {
  if (id === 'ho-chi-minh') return 'hcm';
  if (id === 'ha-noi' || id === 'hung-yen' || id === 'phu-tho') return id;
  for (const r of REGIONS) if (r.provinces.includes(id)) return r.stable_id;
  return 'khac:' + id;
}

// Tên quận/huyện/khu công nghiệp hay gặp trong tin (để nhận ra TP.HCM, Hà Nội khi người viết không ghi tên tỉnh).
const EXTRA: Record<string, string[]> = {
  'ho-chi-minh': ['hcm', 'tphcm', 'tp hcm', 'sg', 'sai gon', 'saigon', 'ho chi minh', 'thu duc', 'cu chi', 'hoc mon', 'binh chanh', 'nha be', 'go vap', 'tan binh', 'binh tan', 'tan phu', 'binh thanh', 'phu nhuan', 'thu dau mot', 'di an', 'thuan an', 'ben cat', 'tan uyen', 'ba ria', 'vung tau', 'phu my', 'tan tao', 'vsip', 'cat lai', 'binh duong'],
  'ha-noi': ['hn', 'ha noi', 'hanoi', 'long bien', 'dong anh', 'gia lam', 'cau giay', 'tu liem', 'ha dong', 'soc son', 'thuong tin', 'quang minh', 'thang long'],
  'phu-tho': ['vinh yen', 'phuc yen', 'viet tri', 'binh xuyen'],
  'hung-yen': ['pho noi', 'van lam', 'my hao', 'thai binh'],
};
const REGION_WORDS: Record<string, string[]> = { 'mien-tay': ['mien tay', 'dbscl', 'dong bang song cuu long'], 'mien-trung': ['mien trung'] };

type Key = { key: string; area: Area };
const KEYS: Key[] = (() => {
  const out: Key[] = [];
  const add = (k: string, area: Area) => { const n = norm(k.replace(/^tp\.?\s*/i, '')); if (n.trim().length >= 2) out.push({ key: n, area }); };
  for (const l of locations as Loc[]) {
    const area = areaOfProvince(l.stable_id);
    for (const k of [l.current_name, ...l.merged_from, ...l.aliases, ...(EXTRA[l.stable_id] || [])]) add(k, area);
  }
  for (const r of REGIONS) for (const k of [...r.aliases, ...(REGION_WORDS[r.stable_id] || [])]) add(k, r.stable_id);
  // khóa dài khớp trước (ví dụ "ha noi" trước "hn")
  return out.sort((a, b) => b.key.length - a.key.length);
})();

/** Khu vực nhắc tới trong văn bản, theo thứ tự xuất hiện (đầu tiên thường là điểm đi). */
export function findAreas(text: string): Area[] {
  const t = norm(text);
  const hits: { pos: number; area: Area }[] = [];
  const used: [number, number][] = [];
  for (const { key, area } of KEYS) {
    let from = 0;
    for (;;) {
      const i = t.indexOf(key, from);
      if (i < 0) break;
      from = i + 1;
      if (used.some(([a, b]) => i < b && i + key.length > a)) continue;
      used.push([i, i + key.length]);
      hits.push({ pos: i, area });
    }
  }
  const seen = new Set<Area>();
  return hits.sort((a, b) => a.pos - b.pos).map((h) => h.area).filter((a) => (seen.has(a) ? false : (seen.add(a), true)));
}

const label = (a: Area) => SERVED_AREAS[a] || a.replace(/^khac:/, '');

/** Tuyến công ty phục vụ: TP.HCM ⇄ khu vực phục vụ, hoặc nội/ngoại thành TP.HCM. */
export function servedRoute(areas: Area[]): string | null {
  if (!areas.includes('hcm')) return null;
  const other = areas.find((a) => a !== 'hcm' && a in SERVED_AREAS);
  if (other) return areas.indexOf('hcm') < areas.indexOf(other) ? `TP.HCM → ${label(other)}` : `${label(other)} → TP.HCM`;
  if (areas.length === 1) return 'Nội/ngoại thành TP.HCM';
  return null;
}

// ---------- Tin "cần xe" ----------
const NEED = /\b(can (tim )?(xe|nha xe|chanh xe|don vi van chuyen|ben van chuyen|cho|van chuyen|chuyen|ship|gui|ghep|thue|1 xe|mot xe|xe tai|xe container)|tim (xe|nha xe|don vi van chuyen|chanh xe)|thue xe (tai|cho hang)|ai (co|nhan) (xe|cho|cho hang|van chuyen)|co (xe|ben) nao|xe nao (chay|di|ve|nhan)|nho tu van (xe|van chuyen)|xin (gia|bao gia) (van chuyen|cho hang|xe)|bao gia (van chuyen|cho hang))\b/;
const OFFER = /\b(nhan (van chuyen|cho hang|ghep hang|cho|chuyen hang)|chuyen (nhan|cung cap)|dich vu van chuyen|cho thue xe|xe (chieu ve|ve rong|trong|tai cho thue)|(can|tim) hang (di|ve|chieu)|nhan hang di|gia re nhat|uy tin gia re|lien he ngay|hotline)\b/;
const CARGO = /\b(may moc|thiet bi|noi that|do go|ban ghe|giuong|tu bep|tu ao|sofa|gia dung|dien may|hang kho|pallet|kien hang|hang hoa|thung hang|vat tu|[0-9]+ ?(tan|kg|khoi|m3|kien|pallet))\b/;
const URGENT = /\b(gap|hom nay|ngay mai|sang mai|toi nay|trong ngay|tuan nay)\b/;

export interface PostScore { score: number; need: boolean; offer: boolean; route: string | null; areas: Area[]; reasons: string[]; alert: boolean }

export function scorePost(text: string): PostScore {
  const t = norm(text);
  const reasons: string[] = [];
  let score = 0;
  const need = NEED.test(t);
  const offer = OFFER.test(t);
  if (need) { score += 40; reasons.push('có ý cần xe'); }
  const areas = findAreas(text);
  const route = servedRoute(areas);
  if (route) { score += 35; reasons.push('đúng tuyến: ' + route); }
  else if (areas.includes('hcm')) { score += 10; reasons.push('có nhắc TP.HCM'); }
  else if (areas.some((a) => a in SERVED_AREAS)) { score += 5; reasons.push('có nhắc khu vực phục vụ'); }
  if (CARGO.test(t)) { score += 10; reasons.push('nêu loại hàng'); }
  if (URGENT.test(t)) { score += 10; reasons.push('cần gấp'); }
  if (offer) { score -= 50; reasons.push('giống tin quảng cáo của bên vận tải'); }
  score = Math.max(0, Math.min(100, score));
  return { score, need, offer, route, areas, reasons, alert: need && !offer && !!route && score >= 70 };
}

// ---------- Doanh nghiệp tiềm năng ----------
export const INDUSTRIES: Record<string, { label: string; points: number }> = {
  'may-moc': { label: 'Máy móc, cơ khí, thiết bị', points: 30 },
  'noi-that': { label: 'Nội thất, đồ gỗ, gia dụng', points: 30 },
  'san-xuat': { label: 'Nhà máy, xưởng sản xuất', points: 28 },
  'phan-phoi': { label: 'Bán sỉ, phân phối, kho hàng', points: 28 },
  xnk: { label: 'Xuất nhập khẩu', points: 25 },
  'vat-lieu': { label: 'Vật tư, vật liệu, kim khí', points: 20 },
  'thuong-mai': { label: 'Công ty thương mại', points: 12 },
  khac: { label: 'Khác', points: 5 },
};

const TRANSPORT = /\b(van tai|logistics?|chuyen phat|giao nhan|forwarding|express|taxi|xe khach|cho thue xe|nha xe|chanh xe|shipping)\b/;
const NAME_RULES: [RegExp, string][] = [
  [/\b(may moc|co khi|thiet bi|machinery|engineering|dong co|thang may|may phat|tu dong hoa)\b/, 'may-moc'],
  [/\b(noi that|do go|furniture|sofa|giuong|tu bep|ban ghe|nem|gia dung|dien may|thiet bi bep|interior)\b/, 'noi-that'],
  [/\b(san xuat|nha may|xi nghiep|factory|manufactur\w*|bao bi|nhua|det may|may mac|thuc pham|packaging)\b/, 'san-xuat'],
  [/\b(phan phoi|dai ly|tong kho|kho hang|ban si|distribution|distributor|wholesale)\b/, 'phan-phoi'],
  [/\b(xuat nhap khau|xnk|import|export|imex)\b/, 'xnk'],
  [/\b(vat lieu|sat thep|thep|kim khi|gach|xi mang|ong nuoc|thiet bi ve sinh|vat tu)\b/, 'vat-lieu'],
];
const LEGAL = /\b(cong ty|cty|tnhh|co phan|jsc|co ltd|ltd|corporation|corp|tap doan|doanh nghiep)\b/;

/** Ngành từ tên + thẻ OpenStreetMap. null = công ty vận tải/giao nhận (đối thủ), bỏ qua. */
export function industryOf(name: string, tags: Record<string, string> = {}): string | null {
  const n = norm(name);
  if (TRANSPORT.test(n) || tags.office === 'logistics' || tags.office === 'courier' || tags.shop === 'car_rental') return null;
  for (const [re, ind] of NAME_RULES) if (re.test(n)) return ind;
  const { shop, craft, industrial, building, man_made } = tags;
  if (['furniture', 'kitchen', 'bed', 'interior_decoration', 'appliance', 'houseware'].includes(shop)) return 'noi-that';
  if (['carpenter', 'cabinet_maker'].includes(craft)) return 'noi-that';
  if (['metal_construction', 'machinist'].includes(craft) || shop === 'machinery' || shop === 'agrarian') return 'may-moc';
  if (shop === 'wholesale' || industrial === 'warehouse' || building === 'warehouse') return 'phan-phoi';
  if (man_made === 'works' || industrial || building === 'industrial') return 'san-xuat';
  if (['trade', 'hardware', 'doityourself'].includes(shop)) return 'vat-lieu';
  if (LEGAL.test(n) || tags.office === 'company') return 'thuong-mai';
  return 'khac';
}

export interface ProspectInput {
  name: string; industry: string; province?: string | null; phone?: string | null; website?: string | null; email?: string | null;
  /** Ngày thành lập / mở cửa (OSM start_date hoặc cột "Ngày thành lập" khi nhập CSV): "2025", "2025-03", "2025-03-01", "01/03/2025" */
  startDate?: string | number | null;
  /** Lần sửa gần nhất của đối tượng trên OpenStreetMap và số phiên bản (1 = mới được thêm, chưa ai sửa) */
  mappedAt?: string | number | null; osmVersion?: number | null;
  now?: Date;
}

/** Điểm cộng cho doanh nghiệp mới: thường chưa có đơn vị vận chuyển quen. */
export const NEW_BUSINESS_POINTS = 12;
export const NEWLY_MAPPED_POINTS = 8;

/** Đọc ngày kiểu "2025", "2025-03", "2025-03-01", "01/03/2025", "03/2025". null nếu không hiểu. */
export function parseLooseDate(v?: string | number | null): Date | null {
  if (typeof v === 'number') { if (!Number.isFinite(v) || v <= 0) return null; if (v >= 1800 && v <= 2100) return new Date(Date.UTC(v, 0, 1)); return new Date(v < 1e12 ? v * 1000 : v); } // năm, hoặc giây epoch từ osmium
  const t = String(v ?? '').trim();
  let m = t.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (m) return new Date(Date.UTC(+m[1], (+(m[2] || 1)) - 1, +(m[3] || 1)));
  m = t.match(/^(?:(\d{1,2})\/)?(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +(m[1] || 1)));
  return null;
}
const monthsAgo = (d: Date, now: Date) => (now.getTime() - d.getTime()) / (30.44 * 86400_000);
const mmYYYY = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

export function scoreProspect(p: ProspectInput): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const ind = INDUSTRIES[p.industry] || INDUSTRIES.khac;
  let score = ind.points;
  reasons.push(`${ind.label} (+${ind.points})`);
  if (p.province) {
    const a = areaOfProvince(p.province);
    const pts = a === 'hcm' ? 25 : a in SERVED_AREAS ? 20 : 5;
    score += pts;
    reasons.push(`${a in SERVED_AREAS ? 'ở khu vực công ty chạy' : 'ngoài tuyến chính'} (+${pts})`);
  }
  if (p.phone) { score += 10; reasons.push('có số điện thoại công khai (+10)'); }
  if (p.website) { score += 8; reasons.push('có website (+8)'); }
  if (p.email) { score += 5; reasons.push('có email (+5)'); }
  if (LEGAL.test(norm(p.name))) { score += 5; reasons.push('là công ty (+5)'); }
  const now = p.now || new Date();
  const started = parseLooseDate(p.startDate);
  const mapped = parseLooseDate(p.mappedAt);
  if (started && monthsAgo(started, now) >= -1 && monthsAgo(started, now) <= 24) {
    score += NEW_BUSINESS_POINTS; reasons.push(`mới thành lập/mới mở từ ${mmYYYY(started)} (+${NEW_BUSINESS_POINTS})`);
  } else if (!started && mapped && p.osmVersion === 1 && monthsAgo(mapped, now) <= 12) {
    score += NEWLY_MAPPED_POINTS; reasons.push(`mới xuất hiện trên bản đồ ${mmYYYY(mapped)}, có thể mới mở (+${NEWLY_MAPPED_POINTS})`);
  }
  return { score: Math.min(100, score), reasons };
}

/** Chuẩn hóa số điện thoại VN về dạng 0xxxxxxxxx; trả null nếu không hợp lệ. */
export function cleanPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const first = String(raw).split(/[;,/]| hoặc | or /)[0];
  let d = first.replace(/[^\d+]/g, '');
  if (d.startsWith('+84')) d = '0' + d.slice(3);
  else if (d.startsWith('84') && d.length === 11) d = '0' + d.slice(2);
  return /^0\d{9,10}$/.test(d) ? d : null;
}

/** Tìm tỉnh theo tên (tên mới hoặc tên cũ trước sáp nhập). */
export function provinceByName(name?: string | null): string | null {
  if (!name) return null;
  const n = norm(name.replace(/^(tinh|thanh pho|tp\.?)\s+/i, ''));
  for (const l of locations as Loc[]) {
    for (const k of [l.current_name, ...l.merged_from, ...l.aliases, ...(EXTRA[l.stable_id] || [])]) {
      const kk = norm(k.replace(/^tp\.?\s*/i, ''));
      if (kk.trim().length > 3 && n.includes(kk)) return l.stable_id;
    }
  }
  return null;
}

export const PROVINCE_NAMES: Record<string, string> = Object.fromEntries((locations as Loc[]).map((l) => [l.stable_id, l.current_name]));
