import { describe, it, expect } from 'vitest';
import { makeWorker, loginAs, ADMIN_PW, STAFF_PW, postQuote, validBody } from './helpers';

const ORIGIN = 'https://staging.example.test';
const KEY = 'k'.repeat(40);
type W = Awaited<ReturnType<typeof makeWorker>>;
// Ảnh JPEG giả (vài byte), đủ để kiểm tra mã hóa/giải mã.
const IMG = 'data:image/jpeg;base64,' + btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 0xff, 0xd9));

async function register(w: W, phone = '0901234567', over: Record<string, unknown> = {}) {
  const r = await w.fetch('/api/ctv/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'CF-Connecting-IP': '5.5.5.' + phone.slice(-2) },
    body: JSON.stringify({ full_name: 'Nguyễn Văn Hùng', phone, password: 'matkhau123', consent: true, turnstile_token: 'tok', ...over }),
  });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  return { r, cookie, h: { Cookie: cookie, 'Content-Type': 'application/json', Origin: ORIGIN } };
}
const ref = (over: Record<string, unknown> = {}) => ({
  customer_phone: '0987654321', pickup: 'Bình Tân, TP.HCM', dropoff: 'Cần Thơ', cargo: '5 tấn sắt thép', needed_when: 'ngay-mai',
  intro_note: 'Anh Hùng bên cửa hàng VLXD giới thiệu', talked_to_customer: true, ...over,
});

describe('CTV: đăng ký, đăng nhập', () => {
  it('đăng ký cần đồng ý xử lý dữ liệu, Turnstile; số trùng bị từ chối; đăng nhập đúng/sai', async () => {
    const w = await makeWorker({ vars: { CTV_DATA_KEY: KEY } });
    const bad = await register(w, '0901234567', { consent: false });
    expect(bad.r.status).toBe(422);
    const { r, cookie } = await register(w);
    expect(r.status).toBe(201);
    expect(cookie).toMatch(/^pn_ctv=/);
    expect((await register(w)).r.status).toBe(409);

    const me = await w.fetch('/api/ctv/me', { headers: { Cookie: cookie } });
    const d = await me.json() as { profile: { code: string; full_name: string }; balances: { available: number }; kyc_allowed: boolean };
    expect(d.profile.code).toMatch(/^CTV-/);
    expect(d.balances.available).toBe(0);
    expect(d.kyc_allowed).toBe(false);

    const login = (pw: string) => w.fetch('/api/ctv/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ phone: '090 123 4567', password: pw }) });
    expect((await login('sai-mat-khau')).status).toBe(401);
    expect((await login('matkhau123')).status).toBe(200);
    expect((await w.fetch('/api/ctv/me')).status).toBe(401);
  });

  it('Turnstile sai thì không tạo tài khoản; khác origin bị chặn', async () => {
    const w = await makeWorker({ turnstile: 'fail' });
    expect((await register(w)).r.status).toBe(403);
    const r = await w.fetch('/api/ctv/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test' }, body: '{}' });
    expect(r.status).toBe(403);
  });
});

describe('CTV: gửi đơn và chống rác', () => {
  it('bắt buộc tích đã nói chuyện với khách; báo Telegram ngay', async () => {
    const w = await makeWorker({ vars: { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' } });
    const { h } = await register(w);
    const r1 = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref({ talked_to_customer: false })) });
    expect(r1.status).toBe(422);
    const r2 = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref()) });
    expect(r2.status).toBe(201);
    await new Promise((r) => setTimeout(r, 50));
    const tg = w.calls.filter((c) => c.url.includes('api.telegram.org'));
    expect(tg.some((c) => c.body.includes('Đơn giới thiệu mới') && c.body.includes('+84987654321'))).toBe(true);
  });

  it('chặn trùng SĐT trong 30 ngày, khách cũ, khách đã tự gửi yêu cầu, số của chính CTV', async () => {
    const w = await makeWorker();
    const a = await register(w, '0901111111');
    const b = await register(w, '0902222222');
    expect((await w.fetch('/api/ctv/referrals', { method: 'POST', headers: a.h, body: JSON.stringify(ref()) })).status).toBe(201);
    const dup = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: b.h, body: JSON.stringify(ref()) });
    expect(dup.status).toBe(409);
    // khách tự gửi yêu cầu báo giá trên web
    expect((await postQuote(w, validBody({ phone: '0933333333' }))).status).toBe(201);
    expect((await w.fetch('/api/ctv/referrals', { method: 'POST', headers: b.h, body: JSON.stringify(ref({ customer_phone: '0933333333' })) })).status).toBe(409);
    // khách cũ do chủ DN nhập
    const adm = await loginAs(w, 'admin', ADMIN_PW);
    const k = await w.fetch('/api/admin/ctv/known-customers', { method: 'POST', headers: adm.h(), body: JSON.stringify({ text: '0944444444, , khách quen\n0312345678 sai' }) });
    expect(((await k.json()) as { added: number }).added).toBe(1);
    expect((await w.fetch('/api/ctv/referrals', { method: 'POST', headers: b.h, body: JSON.stringify(ref({ customer_phone: '0944444444' })) })).status).toBe(409);
    // số của chính mình
    expect((await w.fetch('/api/ctv/referrals', { method: 'POST', headers: b.h, body: JSON.stringify(ref({ customer_phone: '0902222222' })) })).status).toBe(422);
  });

  it('CTV mới tối đa 5 đơn/ngày', async () => {
    const w = await makeWorker();
    const { h } = await register(w);
    for (let i = 0; i < 5; i++) {
      const r = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref({ customer_phone: '098765430' + i })) });
      expect(r.status).toBe(201);
    }
    const r = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref({ customer_phone: '0987654399' })) });
    expect(r.status).toBe(429);
  });

  it('tự khóa khi hơn một nửa đơn là rác/không liên lạc được', async () => {
    const w = await makeWorker();
    const { h } = await register(w);
    const adm = await loginAs(w, 'admin', ADMIN_PW);
    for (let i = 0; i < 4; i++) await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref({ customer_phone: '098765431' + i })) });
    const list = (await (await w.fetch('/api/admin/ctv/referrals', { headers: adm.h() })).json()) as { items: { id: number }[] };
    const ids = list.items.map((x) => x.id);
    await w.fetch(`/api/admin/ctv/referrals/${ids[0]}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'SPAM' }) });
    await w.fetch(`/api/admin/ctv/referrals/${ids[1]}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'CANCELLED', cancel_reason: 'khong-lien-lac' }) });
    await w.fetch(`/api/admin/ctv/referrals/${ids[2]}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'CANCELLED', cancel_reason: 'gia-cao' }) });
    const last = await w.fetch(`/api/admin/ctv/referrals/${ids[3]}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'CANCELLED', cancel_reason: 'khong-biet-ctv' }) });
    expect(((await last.json()) as { affiliate_locked: boolean }).affiliate_locked).toBe(true);
    const r = await w.fetch('/api/ctv/referrals', { method: 'POST', headers: h, body: JSON.stringify(ref({ customer_phone: '0987654320' })) });
    expect(r.status).toBe(403);
    const me = (await (await w.fetch('/api/ctv/me', { headers: h })).json()) as { referrals: { cancel_label: string }[]; reputation: number };
    expect(me.referrals.some((x) => x.cancel_label === 'Khách thấy giá cao')).toBe(true);
    expect(me.reputation).toBeLessThan(100);
  });
});

describe('CTV: thưởng, CCCD, thanh toán', () => {
  it('luồng đầy đủ: hoàn thành → tạm tính → khách trả → được rút → CCCD → kỳ thanh toán → khấu trừ TNCN', async () => {
    const w = await makeWorker({ vars: { CTV_DATA_KEY: KEY } });
    const c = await register(w);
    const adm = await loginAs(w, 'admin', ADMIN_PW);
    const staff = await loginAs(w, 'staff', STAFF_PW);

    // Chưa có mức thưởng nào: trang chương trình trả danh sách rỗng (không bịa số)
    const prog0 = (await (await w.fetch('/api/ctv/program')).json()) as { tiers: unknown[] };
    expect(prog0.tiers).toEqual([]);
    expect((await w.fetch('/api/admin/ctv/tiers', { method: 'POST', headers: staff.h(), body: JSON.stringify({ vehicle_label: 'Xe 5 – 8 tấn', route_label: 'HCM – miền Tây', amount_vnd: 3000000 }) })).status).toBe(403);
    expect((await w.fetch('/api/admin/ctv/tiers', { method: 'POST', headers: adm.h(), body: JSON.stringify({ vehicle_label: 'Xe 5 – 8 tấn', route_label: 'HCM – miền Tây', amount_vnd: 3000000 }) })).status).toBe(201);
    await w.fetch('/api/admin/ctv/settings', { method: 'PUT', headers: adm.h(), body: JSON.stringify({ recurring_bonus_vnd: 2500000, min_payout_vnd: 500000 }) });
    const prog = (await (await w.fetch('/api/ctv/program')).json()) as { tiers: { amount_vnd: number }[]; recurring_bonus_vnd: number };
    expect(prog.tiers[0].amount_vnd).toBe(3000000);
    const meta = (await (await w.fetch('/api/admin/ctv/meta', { headers: adm.h() })).json()) as { tiers: { id: number }[] };

    // Chưa có thưởng thì chưa được nộp CCCD
    expect((await w.fetch('/api/ctv/payout-info', { method: 'PUT', headers: c.h, body: JSON.stringify({}) })).status).toBe(409);

    await w.fetch('/api/ctv/referrals', { method: 'POST', headers: c.h, body: JSON.stringify(ref()) });
    const id = ((await (await w.fetch('/api/admin/ctv/referrals', { headers: staff.h() })).json()) as { items: { id: number }[] }).items[0].id;
    // nhân viên đổi trạng thái được, nhưng không tự chốt thưởng
    expect((await w.fetch(`/api/admin/ctv/referrals/${id}`, { method: 'PATCH', headers: staff.h(), body: JSON.stringify({ status: 'DISPATCHED' }) })).status).toBe(200);
    expect((await w.fetch(`/api/admin/ctv/referrals/${id}`, { method: 'PATCH', headers: staff.h(), body: JSON.stringify({ status: 'COMPLETED', tier_id: meta.tiers[0].id }) })).status).toBe(403);
    expect((await w.fetch(`/api/admin/ctv/referrals/${id}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'COMPLETED' }) })).status).toBe(422);
    expect((await w.fetch(`/api/admin/ctv/referrals/${id}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'COMPLETED', tier_id: meta.tiers[0].id, trip_value_vnd: 15000000 }) })).status).toBe(200);
    // khách đi thêm chuyến
    expect((await w.fetch(`/api/admin/ctv/referrals/${id}/repeat`, { method: 'POST', headers: adm.h(), body: JSON.stringify({ note: 'chuyến 2' }) })).status).toBe(201);

    let me = (await (await w.fetch('/api/ctv/me', { headers: c.h })).json()) as { balances: Record<string, number>; kyc_allowed: boolean; referrals: Record<string, unknown>[] };
    expect(me.balances.pending).toBe(5500000);
    expect(me.balances.available).toBe(0);
    expect(me.kyc_allowed).toBe(true);
    expect(me.referrals[0]).not.toHaveProperty('trip_value_vnd'); // CTV không thấy giá trị chuyến

    // Khách trả cước → được rút
    const det = (await (await w.fetch(`/api/admin/ctv/referrals/${id}`, { headers: adm.h() })).json()) as { earnings: { id: number }[] };
    for (const e of det.earnings) expect((await w.fetch(`/api/admin/ctv/earnings/${e.id}/customer-paid`, { method: 'POST', headers: adm.h() })).status).toBe(200);
    me = (await (await w.fetch('/api/ctv/me', { headers: c.h })).json()) as typeof me;
    expect(me.balances.available).toBe(5500000);

    // CCCD: tên chủ tài khoản phải khớp tên trên CCCD
    const kyc = (over: Record<string, unknown> = {}) => JSON.stringify({ full_name_on_id: 'Nguyễn Văn Hùng', cccd: '079090001234', bank_name: 'Vietcombank', bank_account: '0123456789', account_holder: 'NGUYEN VAN HUNG', consent: true, cccd_front: IMG, cccd_back: IMG, ...over });
    expect((await w.fetch('/api/ctv/payout-info', { method: 'PUT', headers: c.h, body: kyc({ account_holder: 'TRAN VAN B' }) })).status).toBe(422);
    expect((await w.fetch('/api/ctv/payout-info', { method: 'PUT', headers: c.h, body: kyc() })).status).toBe(200);
    // Dữ liệu lưu dạng mã hóa
    const raw = await w.db.prepare('SELECT cccd_enc, bank_account_enc FROM ctv_kyc').first<{ cccd_enc: string; bank_account_enc: string }>();
    expect(raw!.cccd_enc).not.toContain('079090001234');
    expect(raw!.bank_account_enc).not.toContain('0123456789');

    const affId = ((await (await w.fetch('/api/admin/ctv/affiliates', { headers: adm.h() })).json()) as { items: { id: number }[] }).items[0].id;
    expect((await w.fetch(`/api/admin/ctv/affiliates/${affId}/kyc`, { headers: staff.h() })).status).toBe(403);
    const plain = (await (await w.fetch(`/api/admin/ctv/affiliates/${affId}/kyc`, { headers: adm.h() })).json()) as { cccd: string; bank_account: string };
    expect(plain.cccd).toBe('079090001234');
    const img = await w.fetch(`/api/admin/ctv/affiliates/${affId}/kyc/front`, { headers: adm.h() });
    expect(img.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await img.arrayBuffer())[0]).toBe(0xff);

    // Chưa duyệt CCCD thì chưa vào kỳ thanh toán
    const mk = () => w.fetch('/api/admin/ctv/payouts', { method: 'POST', headers: adm.h(), body: JSON.stringify({ period: '2026-12' }) });
    expect(((await (await mk()).json()) as { created: number }).created).toBe(0);
    await w.fetch(`/api/admin/ctv/affiliates/${affId}/kyc`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'VERIFIED' }) });
    expect(((await (await mk()).json()) as { created: number }).created).toBe(1);
    const pays = (await (await w.fetch('/api/admin/ctv/payouts?period=2026-12', { headers: adm.h() })).json()) as { items: { id: number; gross_vnd: number; pit_vnd: number; net_vnd: number }[] };
    expect(pays.items[0]).toMatchObject({ gross_vnd: 5500000, pit_vnd: 550000, net_vnd: 4950000 }); // ≥ 5 triệu: khấu trừ 10%
    const x = await w.fetch('/api/admin/ctv/payouts/export.xlsx?period=2026-12', { headers: adm.h() });
    expect(x.status).toBe(200);
    expect((await w.fetch(`/api/admin/ctv/payouts/${pays.items[0].id}/paid`, { method: 'POST', headers: adm.h() })).status).toBe(200);
    me = (await (await w.fetch('/api/ctv/me', { headers: c.h })).json()) as typeof me;
    expect(me.balances).toMatchObject({ available: 0, processing: 0, paid: 5500000 });

    // Nghỉ làm CTV: xóa CCCD, tài khoản, ảnh
    expect((await w.fetch('/api/ctv/close', { method: 'POST', headers: c.h, body: JSON.stringify({ confirm: 'NGHI' }) })).status).toBe(200);
    expect(await w.db.prepare('SELECT COUNT(*) AS n FROM ctv_kyc_files').first('n')).toBe(0);
    expect(await w.db.prepare('SELECT COUNT(*) AS n FROM ctv_kyc').first('n')).toBe(0);
    expect((await w.fetch('/api/ctv/me', { headers: c.h })).status).toBe(401);
  });

  it('khoản dưới ngưỡng không khấu trừ; chưa cấu hình khóa mã hóa thì không nhận CCCD', async () => {
    const w = await makeWorker();
    const c = await register(w);
    const adm = await loginAs(w, 'admin', ADMIN_PW);
    await w.fetch('/api/ctv/referrals', { method: 'POST', headers: c.h, body: JSON.stringify(ref()) });
    const id = ((await (await w.fetch('/api/admin/ctv/referrals', { headers: adm.h() })).json()) as { items: { id: number }[] }).items[0].id;
    await w.fetch(`/api/admin/ctv/referrals/${id}`, { method: 'PATCH', headers: adm.h(), body: JSON.stringify({ status: 'COMPLETED', reward_vnd: 300000 }) });
    expect((await w.fetch('/api/ctv/payout-info', { method: 'PUT', headers: c.h, body: '{}' })).status).toBe(503);
    const { pitFor } = await import('../../src/lib/ctv');
    expect(pitFor(300000, { pit_threshold_vnd: 5_000_000, pit_rate: 0.1 })).toBe(0);
    expect(pitFor(4_999_999, { pit_threshold_vnd: 5_000_000, pit_rate: 0.1 })).toBe(0);
  });
});
