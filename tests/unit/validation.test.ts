import { describe, expect, it } from 'vitest';
import { normalizeVnPhone, todayVN, validateQuote } from '../../src/lib/quote-validation';

const base = { pickup: 'KCN Tân Tạo, TP.HCM', dropoff: 'Long Biên, Hà Nội', cargo_type: 'noi-that', phone: '0912 345 678' };
const NOW = new Date('2026-12-05T20:00:00Z'); // = 06/12 03:00 giờ VN

describe('normalizeVnPhone', () => {
  it.each([
    ['0912345678', '+84912345678'], ['+84 912 345 678', '+84912345678'], ['84912345678', '+84912345678'],
    ['091.234.5678', '+84912345678'], ['02838123456', '+842838123456'], ['19001234', '19001234'],
  ])('%s → %s', (i, o) => expect(normalizeVnPhone(i)).toBe(o));
  it.each(['', '12345', '0112345678', '091234567', 'abc0912345678', '+1 415 555 0100', null])('từ chối %s', (i) => expect(normalizeVnPhone(i as string)).toBeNull());
});

describe('validateQuote', () => {
  it('hợp lệ với 4 trường bắt buộc', () => {
    const r = validateQuote(base, NOW);
    expect(r.ok).toBe(true);
    expect(r.value.phone).toBe('+84912345678');
    expect(r.value.load_type).toBe('chua-ro');
  });
  it('T03: thiếu SĐT/tuyến/loại hàng bị chặn', () => {
    const r = validateQuote({}, NOW);
    expect(r.ok).toBe(false);
    expect(Object.keys(r.errors).sort()).toEqual(['cargo_type', 'dropoff', 'phone', 'pickup']);
  });
  it('cho phép chở trong cùng một tỉnh; ghép địa chỉ chi tiết với tỉnh', () => {
    const r = validateQuote({ ...base, pickup: 'TP. Hồ Chí Minh', pickup_detail: 'KCN Tân Tạo, Q. Bình Tân', dropoff: 'TP. Hồ Chí Minh', dropoff_detail: 'Thủ Đức' }, NOW);
    expect(r.ok).toBe(true);
    expect(r.value?.pickup).toBe('KCN Tân Tạo, Q. Bình Tân, TP. Hồ Chí Minh');
    expect(r.value?.dropoff).toBe('Thủ Đức, TP. Hồ Chí Minh');
    expect(validateQuote({ ...base, pickup: '', pickup_detail: 'Thủ Đức' }, NOW).errors.pickup).toBeTruthy();
  });
  it('số âm/không hữu hạn bị từ chối', () => {
    const r = validateQuote({ ...base, weight_kg: -5, pieces: 'Infinity' }, NOW);
    expect(r.errors.weight_kg).toBeTruthy();
    expect(r.errors.pieces).toBeTruthy();
  });
  it('ngày quá khứ theo giờ VN bị từ chối, hôm nay theo giờ VN được chấp nhận', () => {
    expect(todayVN(NOW)).toBe('2026-12-06');
    expect(validateQuote({ ...base, pickup_date: '2026-12-05' }, NOW).errors.pickup_date).toBeTruthy();
    expect(validateQuote({ ...base, pickup_date: '2026-12-06' }, NOW).ok).toBe(true);
  });
  it('enum lạ bị từ chối', () => {
    expect(validateQuote({ ...base, load_type: 'xyz' }, NOW).errors.load_type).toBeTruthy();
    expect(validateQuote({ ...base, cargo_type: 'bomb' }, NOW).errors.cargo_type).toBeTruthy();
  });
  it('giới hạn độ dài và loại ký tự điều khiển', () => {
    expect(validateQuote({ ...base, notes: 'a'.repeat(1001) }, NOW).errors.notes).toBeTruthy();
    expect(validateQuote({ ...base, contact_name: 'An\u0000\nB' }, NOW).value.contact_name).toBe('An B');
  });
});
