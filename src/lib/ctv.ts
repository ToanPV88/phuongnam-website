// Chương trình cộng tác viên giới thiệu khách. Dùng chung cho trang /ctv/ và Worker. Không phụ thuộc thư viện ngoài.
import { normalizeVnPhone, todayVN } from './quote-validation';

export const REFERRAL_STATUSES = {
  RECEIVED: 'Đã nhận',
  QUOTED: 'Đã báo giá',
  DISPATCHED: 'Đã điều xe',
  COMPLETED: 'Hoàn thành',
  CANCELLED: 'Hủy',
  SPAM: 'Đơn rác',
} as const;
export type ReferralStatus = keyof typeof REFERRAL_STATUSES;

/** Lý do hủy. `bad: true` = tính vào tỉ lệ đơn xấu (tự khóa tài khoản). */
export const CANCEL_REASONS: Record<string, { label: string; bad: boolean }> = {
  'gia-cao': { label: 'Khách thấy giá cao', bad: false },
  'da-thue-xe-khac': { label: 'Khách đã thuê xe khác', bad: false },
  'doi-lich': { label: 'Khách hoãn hoặc không còn nhu cầu', bad: false },
  'khong-phu-hop': { label: 'Công ty không nhận được chuyến này (tuyến, loại hàng, thời gian)', bad: false },
  'khong-lien-lac': { label: 'Không liên lạc được với khách', bad: true },
  'khong-biet-ctv': { label: 'Khách không biết người giới thiệu, không đồng ý được gọi', bad: true },
  'khac': { label: 'Lý do khác', bad: false },
};

export const NEEDED_WHEN = {
  'hom-nay': 'Hôm nay',
  'ngay-mai': 'Ngày mai',
  'trong-tuan': 'Trong tuần này',
  'chua-ro': 'Chưa rõ ngày',
} as const;

export const VEHICLE_HINTS = {
  'chua-ro': 'Chưa rõ, cần tư vấn',
  'duoi-3t5': 'Xe dưới 3,5 tấn',
  '5-8t': 'Xe 5 – 8 tấn',
  '10-15t': 'Xe 10 – 15 tấn',
  'lon': 'Xe lớn hơn / container',
  'hang-ghep': 'Hàng ghép (ít hàng)',
} as const;

/** Mặc định cấu hình. Không có mức tiền thưởng nào được đặt sẵn: chủ doanh nghiệp tự nhập. */
export const CTV_DEFAULTS = {
  daily_limit_new: 5,        // CTV mới (dưới 3 đơn hoàn thành): tối đa 5 đơn/ngày
  daily_limit: 20,
  new_until_completed: 3,
  dup_days: 30,              // chặn trùng SĐT/MST trong 30 ngày
  lock_min_resolved: 4,      // cần ít nhất 4 đơn đã có kết quả mới xét tự khóa
  lock_bad_ratio: 0.5,       // hơn 50% đơn không liên lạc được/khách không biết/rác → khóa
  recurring_bonus_vnd: 0,    // 0 = chưa bật thưởng chuyến lặp lại
  recurring_months: 3,
  min_payout_vnd: 0,
  pit_threshold_vnd: 5_000_000, // NĐ 253/2026/NĐ-CP (từ 01/7/2026): khấu trừ 10% khi trả từ 5 triệu đồng/lần
  pit_rate: 0.1,
  payout_note: '',
} as const;
export type CtvSettings = { -readonly [K in keyof typeof CTV_DEFAULTS]: (typeof CTV_DEFAULTS)[K] extends number ? number : string };

const clean = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max + 1) : '';

/** Chuẩn hóa tên để so khớp tên chủ tài khoản với tên trên CCCD: bỏ dấu, viết hoa, gộp khoảng trắng. */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'D').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}
export const normalizeTaxId = (v: unknown) => {
  const s = typeof v === 'string' ? v.replace(/[\s.]/g, '') : '';
  return /^\d{10}(-\d{3})?$/.test(s) ? s : s ? 'invalid' : '';
};

export const formatVnd = (n: number) => n.toLocaleString('vi-VN') + 'đ';

export function validateRegister(body: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const full_name = clean(body.full_name, 100);
  if (full_name.length < 4 || full_name.length > 100 || !/\s/.test(full_name)) errors.full_name = 'Vui lòng nhập đầy đủ họ và tên';
  const phone = normalizeVnPhone(body.phone);
  if (!phone || !phone.startsWith('+84')) errors.phone = 'Số điện thoại chưa đúng (ví dụ 0912 345 678)';
  const zaloRaw = clean(body.zalo, 20);
  const zalo = zaloRaw ? normalizeVnPhone(zaloRaw) : '';
  if (zalo === null) errors.zalo = 'Số Zalo chưa đúng';
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) errors.password = 'Mật khẩu tối thiểu 8 ký tự';
  if (password.length > 128) errors.password = 'Mật khẩu tối đa 128 ký tự';
  if (body.consent !== true) errors.consent = 'Vui lòng đồng ý điều khoản và xử lý dữ liệu để đăng ký';
  return { ok: Object.keys(errors).length === 0, errors, value: { full_name, phone: phone ?? '', zalo: zalo || '', password } };
}

export function validateReferral(body: Record<string, unknown>, now = new Date()) {
  const errors: Record<string, string> = {};
  const customer_phone = normalizeVnPhone(body.customer_phone);
  if (!customer_phone) errors.customer_phone = 'Số điện thoại của khách chưa đúng';
  const customer_name = clean(body.customer_name, 100);
  const tax = normalizeTaxId(body.customer_tax_id);
  if (tax === 'invalid') errors.customer_tax_id = 'Mã số thuế gồm 10 số (hoặc 10 số - 3 số)';
  const pickup = clean(body.pickup, 200);
  const dropoff = clean(body.dropoff, 200);
  if (pickup.length < 2) errors.pickup = 'Nhập nơi bốc hàng (tỉnh/thành, quận/huyện)';
  if (dropoff.length < 2) errors.dropoff = 'Nhập nơi dỡ hàng';
  const cargo = clean(body.cargo, 200);
  if (cargo.length < 3) errors.cargo = 'Nhập loại hàng và khối lượng, ví dụ: 5 tấn sắt thép';
  const vehicle_hint = typeof body.vehicle_hint === 'string' && body.vehicle_hint in VEHICLE_HINTS ? body.vehicle_hint : 'chua-ro';
  const needed_when = typeof body.needed_when === 'string' && body.needed_when in NEEDED_WHEN ? body.needed_when : '';
  if (!needed_when) errors.needed_when = 'Chọn thời gian khách cần xe';
  let needed_date: string | null = null;
  if (body.needed_date) {
    const s = String(body.needed_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s < todayVN(now)) errors.needed_date = 'Ngày không hợp lệ';
    else needed_date = s;
  }
  const intro_note = clean(body.intro_note, 300);
  if (intro_note.length < 5) errors.intro_note = 'Ghi khách biết bạn thế nào để công ty gọi cho tự nhiên, ví dụ: anh Hùng bên kho giới thiệu';
  const notes = clean(body.notes, 1000);
  if (body.talked_to_customer !== true) errors.talked_to_customer = 'Bạn cần nói chuyện với khách và được khách đồng ý trước khi gửi';
  for (const [k, v, m] of [['customer_name', customer_name, 100], ['pickup', pickup, 200], ['dropoff', dropoff, 200], ['cargo', cargo, 200], ['intro_note', intro_note, 300], ['notes', notes, 1000]] as const)
    if (v.length > m) errors[k] = `Tối đa ${m} ký tự`;
  return {
    ok: Object.keys(errors).length === 0, errors,
    value: { customer_phone: customer_phone ?? '', customer_name, customer_tax_id: tax === 'invalid' ? '' : tax, pickup, dropoff, cargo, vehicle_hint, needed_when, needed_date, intro_note, notes },
  };
}

export function validateKyc(body: Record<string, unknown>) {
  const errors: Record<string, string> = {};
  const full_name_on_id = clean(body.full_name_on_id, 100);
  if (full_name_on_id.length < 4 || !/\s/.test(full_name_on_id)) errors.full_name_on_id = 'Nhập họ tên đúng như trên CCCD';
  const cccd = typeof body.cccd === 'string' ? body.cccd.replace(/\s/g, '') : '';
  if (!/^\d{12}$/.test(cccd)) errors.cccd = 'Số CCCD gồm 12 chữ số';
  const bank_name = clean(body.bank_name, 80);
  if (bank_name.length < 2) errors.bank_name = 'Nhập tên ngân hàng';
  const bank_account = typeof body.bank_account === 'string' ? body.bank_account.replace(/[\s.-]/g, '') : '';
  if (!/^\d{6,20}$/.test(bank_account)) errors.bank_account = 'Số tài khoản gồm 6–20 chữ số';
  const account_holder = clean(body.account_holder, 100);
  if (!account_holder) errors.account_holder = 'Nhập tên chủ tài khoản';
  else if (full_name_on_id && normalizeName(account_holder) !== normalizeName(full_name_on_id))
    errors.account_holder = 'Tên chủ tài khoản phải trùng với họ tên trên CCCD';
  if (body.consent !== true) errors.consent = 'Vui lòng đồng ý cho công ty xử lý CCCD và tài khoản để chi trả';
  return { ok: Object.keys(errors).length === 0, errors, value: { full_name_on_id, cccd, bank_name, bank_account, account_holder: normalizeName(account_holder) } };
}

/** Thuế TNCN khấu trừ cho một lần chi trả (đồng). */
export function pitFor(gross: number, s: Pick<CtvSettings, 'pit_threshold_vnd' | 'pit_rate'>): number {
  return gross >= s.pit_threshold_vnd && s.pit_threshold_vnd > 0 ? Math.round(gross * s.pit_rate) : 0;
}

/** Điểm uy tín 0–100: bắt đầu 100, đơn rác −20, đơn không liên lạc được/khách không biết −10, hoàn thành +5 (tối đa 100). */
export function reputation(c: { completed: number; spam: number; bad: number }): number {
  return Math.max(0, Math.min(100, 100 - 20 * c.spam - 10 * c.bad + 5 * c.completed));
}
/** Tự khóa khi đã có đủ đơn có kết quả và hơn một nửa là đơn xấu/rác. */
export function shouldLock(c: { resolved: number; spam: number; bad: number }, s: Pick<CtvSettings, 'lock_min_resolved' | 'lock_bad_ratio'>): boolean {
  return c.resolved >= s.lock_min_resolved && (c.spam + c.bad) / c.resolved > s.lock_bad_ratio;
}
