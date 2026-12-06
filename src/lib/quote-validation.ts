// Dùng chung cho client và Worker. Không phụ thuộc thư viện ngoài.
export const CARGO_TYPES = {
  'hang-tieu-dung': 'Hàng tiêu dùng, bao kiện',
  'noi-that': 'Nội thất, đồ gia dụng',
  'may-moc': 'Máy móc, thiết bị',
  'vat-lieu': 'Vật liệu xây dựng, sắt thép',
  'bao-bi': 'Bao bì, nguyên vật liệu',
  'nong-san': 'Nông sản, thực phẩm khô',
  'dien-tu': 'Điện tử, điện máy',
  'khac': 'Khác',
} as const;
export const LOAD_TYPES = { 'nguyen-chuyen': 'Nguyên chuyến', 'hang-ghep': 'Hàng ghép', 'chua-ro': 'Chưa rõ, cần tư vấn' } as const;
export const SELF_SOURCES = {
  google: 'Tìm trên Google',
  'facebook-zalo': 'Facebook / Zalo',
  'gioi-thieu': 'Người quen giới thiệu',
  'khach-cu': 'Đã từng sử dụng dịch vụ',
  'khac': 'Khác / không nhớ',
} as const;
export const YES_NO_UNKNOWN = ['yes', 'no', 'unknown'] as const;

export type FieldErrors = Record<string, string>;
export interface QuoteInput {
  pickup: string; dropoff: string; cargo_type: string; phone: string;
  contact_name?: string; company?: string; weight_kg?: number | null; pieces?: number | null;
  dimensions?: string; load_type?: string; pickup_date?: string | null; vat?: string;
  loading_help?: string; multi_drop?: string; notes?: string; self_reported_source?: string;
  privacy_ack?: boolean;
}

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max + 1) : '';

/** Chuẩn hóa số điện thoại Việt Nam về dạng +84xxxxxxxxx; trả null nếu không hợp lệ. */
export function normalizeVnPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let d = raw.replace(/[\s.\-()]/g, '');
  if (d.startsWith('+84')) d = '0' + d.slice(3);
  else if (/^84\d{9,10}$/.test(d)) d = '0' + d.slice(2);
  if (/^0[35789]\d{8}$/.test(d)) return '+84' + d.slice(1); // di động 10 số
  if (/^02\d{9}$/.test(d)) return '+84' + d.slice(1); // cố định 11 số
  if (/^1[89]00\d{4,6}$/.test(d)) return d; // tổng đài
  return null;
}

/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export function todayVN(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

function optNumber(v: unknown, max: number): number | null | 'invalid' {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > max) return 'invalid';
  return Math.round(n * 100) / 100;
}
function oneOf(v: unknown, allowed: readonly string[] | Record<string, string>, fallback: string): string {
  if (v === undefined || v === null || v === '') return fallback;
  const list: readonly string[] = Array.isArray(allowed) ? allowed : Object.keys(allowed);
  return typeof v === 'string' && list.includes(v) ? v : 'invalid';
}

export function validateQuote(body: Record<string, unknown>, now = new Date()) {
  const errors: FieldErrors = {};
  // Form chọn tỉnh/thành + địa chỉ chi tiết (không bắt buộc); ghép thành "chi tiết, tỉnh". Cho phép chở trong cùng một tỉnh.
  const place = (main: unknown, detail: unknown) => {
    const m = clean(main, 200);
    const d = clean(detail, 150);
    if (!d) return m;
    if (!m || d.toLowerCase().includes(m.toLowerCase())) return d;
    return `${d}, ${m}`;
  };
  const pickup = place(body.pickup, body.pickup_detail);
  const dropoff = place(body.dropoff, body.dropoff_detail);
  if (clean(body.pickup, 200).length < 2) errors.pickup = 'Vui lòng chọn tỉnh/thành lấy hàng';
  if (clean(body.dropoff, 200).length < 2) errors.dropoff = 'Vui lòng chọn tỉnh/thành giao hàng';

  const cargo_type = oneOf(body.cargo_type, CARGO_TYPES, '');
  if (!cargo_type || cargo_type === 'invalid') errors.cargo_type = 'Vui lòng chọn loại hàng';

  const phone = normalizeVnPhone(body.phone);
  if (!phone) errors.phone = 'Số điện thoại chưa đúng (ví dụ 0912 345 678)';

  const contact_name = clean(body.contact_name, 100);
  const company = clean(body.company, 150);
  const dimensions = clean(body.dimensions, 120);
  const notes = clean(body.notes, 1000);
  if (contact_name.length > 100) errors.contact_name = 'Tối đa 100 ký tự';
  if (company.length > 150) errors.company = 'Tối đa 150 ký tự';
  if (dimensions.length > 120) errors.dimensions = 'Tối đa 120 ký tự';
  if (notes.length > 1000) errors.notes = 'Tối đa 1000 ký tự';

  const weight_kg = optNumber(body.weight_kg, 200_000);
  if (weight_kg === 'invalid') errors.weight_kg = 'Khối lượng phải là số dương (kg)';
  const pieces = optNumber(body.pieces, 100_000);
  if (pieces === 'invalid') errors.pieces = 'Số kiện phải là số dương';

  const load_type = oneOf(body.load_type, LOAD_TYPES, 'chua-ro');
  if (load_type === 'invalid') errors.load_type = 'Lựa chọn không hợp lệ';
  const vat = oneOf(body.vat, YES_NO_UNKNOWN, 'unknown');
  const loading_help = oneOf(body.loading_help, YES_NO_UNKNOWN, 'unknown');
  const multi_drop = oneOf(body.multi_drop, YES_NO_UNKNOWN, 'unknown');
  if (vat === 'invalid') errors.vat = 'Lựa chọn không hợp lệ';
  if (loading_help === 'invalid') errors.loading_help = 'Lựa chọn không hợp lệ';
  if (multi_drop === 'invalid') errors.multi_drop = 'Lựa chọn không hợp lệ';
  const self_reported_source = oneOf(body.self_reported_source, SELF_SOURCES, '');
  if (self_reported_source === 'invalid') errors.self_reported_source = 'Lựa chọn không hợp lệ';

  let pickup_date: string | null = null;
  if (body.pickup_date) {
    const s = String(body.pickup_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) errors.pickup_date = 'Ngày không hợp lệ';
    else if (s < todayVN(now)) errors.pickup_date = 'Ngày lấy hàng không được ở quá khứ';
    else if (s > todayVN(new Date(now.getTime() + 366 * 86400_000))) errors.pickup_date = 'Ngày quá xa';
    else pickup_date = s;
  }

  const value = {
    pickup, dropoff, cargo_type: cargo_type as string, phone: phone ?? '', contact_name, company,
    weight_kg: weight_kg === 'invalid' ? null : weight_kg, pieces: pieces === 'invalid' ? null : pieces,
    dimensions, load_type: load_type as string, pickup_date, vat: vat as string,
    loading_help: loading_help as string, multi_drop: multi_drop as string, notes,
    self_reported_source: (self_reported_source || null) as string | null,
  };
  return { ok: Object.keys(errors).length === 0, errors, value };
}
export type ValidQuote = ReturnType<typeof validateQuote>['value'];
