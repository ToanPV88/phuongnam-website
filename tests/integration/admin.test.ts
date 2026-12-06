import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN_PW, STAFF_PW, loginAs, makeWorker, postQuote, validBody } from './helpers';

let w: Awaited<ReturnType<typeof makeWorker>>;
afterEach(async () => { await w?.mf.dispose(); });

describe('Admin', () => {
  it('T08: chưa đăng nhập không xem/sửa/export được', async () => {
    w = await makeWorker();
    await postQuote(w, validBody());
    for (const [m, p] of [['GET', '/api/admin/leads'], ['GET', '/api/admin/leads/1'], ['PATCH', '/api/admin/leads/1'], ['GET', '/api/admin/leads/export'], ['DELETE', '/api/admin/leads/1'], ['GET', '/api/admin/stats']]) {
      const r = await w.fetch(p, { method: m, headers: { 'Content-Type': 'application/json' }, body: m === 'PATCH' ? '{"status":"WON"}' : undefined });
      expect(r.status, `${m} ${p}`).toBe(401);
    }
    const page = await w.fetch('/admin/', { redirect: 'manual' });
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('/admin/login');
    // cookie giả mạo
    const fake = await w.fetch('/api/admin/leads', { headers: { Cookie: 'pn_admin=eyJ1IjoiYWRtaW4ifQ.fake' } });
    expect(fake.status).toBe(401);
  });

  it('admin chưa cấu hình xác thực → 503, không mở public', async () => {
    w = await makeWorker({ vars: { ADMIN_USERS: '', SESSION_SECRET: '' } });
    expect((await w.fetch('/api/admin/leads')).status).toBe(503);
    expect((await w.fetch('/admin/')).status).toBe(503);
  });

  it('sai mật khẩu → 401; đăng nhập đúng xem được danh sách', async () => {
    w = await makeWorker();
    const bad = await w.fetch('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'u=admin&p=wrong', redirect: 'manual' });
    expect(bad.status).toBe(401);
    await postQuote(w, validBody());
    const s = await loginAs(w, 'admin', ADMIN_PW);
    expect(s.status).toBe(303);
    expect(s.cookie).toContain('pn_admin=');
    const r = await w.fetch('/api/admin/leads', { headers: s.h() });
    const d = (await r.json()) as { total: number; items: { phone: string }[] };
    expect(d.total).toBe(1);
    const page = await w.fetch('/admin/', { headers: { Cookie: s.cookie } });
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'");
  });

  it('CSRF: PATCH thiếu token → 403; có token → cập nhật + lịch sử + ghi chú', async () => {
    w = await makeWorker();
    await postQuote(w, validBody());
    const s = await loginAs(w, 'staff', STAFF_PW);
    const no = await w.fetch('/api/admin/leads/1', { method: 'PATCH', headers: { Cookie: s.cookie, 'Content-Type': 'application/json' }, body: '{"status":"CONTACTED"}' });
    expect(no.status).toBe(403);
    const ok = await w.fetch('/api/admin/leads/1', { method: 'PATCH', headers: s.h(), body: JSON.stringify({ status: 'CONTACTED', note: 'Đã gọi, hẹn báo giá chiều', customer_type: 'new' }) });
    expect(ok.status).toBe(200);
    const d = (await (await w.fetch('/api/admin/leads/1', { headers: s.h() })).json()) as { lead: Record<string, unknown>; history: unknown[]; notes: unknown[] };
    expect(d.lead.status).toBe('CONTACTED');
    expect(d.lead.customer_type).toBe('new');
    expect(d.lead.idempotency_key).toBeUndefined();
    expect(d.history).toHaveLength(2);
    expect(d.notes).toHaveLength(1);
    const bad = await w.fetch('/api/admin/leads/1', { method: 'PATCH', headers: s.h(), body: '{"status":"HACKED"}' });
    expect(bad.status).toBe(422);
  });

  it('T16: nhập lead hotline/giới thiệu giữ nguồn riêng, không ghi đè UTM của lead web', async () => {
    w = await makeWorker();
    await postQuote(w, validBody());
    const s = await loginAs(w, 'staff', STAFF_PW);
    const r = await w.fetch('/api/admin/leads', { method: 'POST', headers: s.h(), body: JSON.stringify({ entry_channel: 'referral', referred_by: 'Anh Minh - xưởng gỗ', customer_type: 'new', self_reported_source: 'gioi-thieu', pickup: 'Biên Hòa', dropoff: 'Đà Nẵng', cargo_type: 'noi-that', phone: '0987654321' }) });
    expect(r.status).toBe(201);
    const rows = await w.db.prepare('SELECT entry_channel, acquisition_channel, utm_source, self_reported_source, referred_by, created_by FROM quote_requests ORDER BY id').all();
    expect(rows.results[0]).toMatchObject({ entry_channel: 'web_form', acquisition_channel: 'paid_search', utm_source: 'google' });
    expect(rows.results[1]).toMatchObject({ entry_channel: 'referral', acquisition_channel: 'referral_offline', utm_source: null, self_reported_source: 'gioi-thieu', referred_by: 'Anh Minh - xưởng gỗ', created_by: 'staff' });
    const st = (await (await w.fetch('/api/admin/stats', { headers: s.h() })).json()) as { byChannel: { k: string; total: number }[] };
    expect(st.byChannel.map((x) => x.k).sort()).toEqual(['paid_search', 'referral_offline']);
    const f = (await (await w.fetch('/api/admin/leads?channel=referral_offline', { headers: s.h() })).json()) as { total: number };
    expect(f.total).toBe(1);
  });

  it('T09: export CSV chỉ cho admin, chống formula injection', async () => {
    w = await makeWorker();
    await postQuote(w, validBody({ contact_name: '=HYPERLINK("http://evil")', company: '+cmd' }));
    const staff = await loginAs(w, 'staff', STAFF_PW);
    expect((await w.fetch('/api/admin/leads/export', { headers: staff.h() })).status).toBe(403);
    const admin = await loginAs(w, 'admin', ADMIN_PW);
    const r = await w.fetch('/api/admin/leads/export', { headers: admin.h() });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('text/csv');
    const text = await r.text();
    expect(text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(text).toContain("'+cmd");
    const log = await w.db.prepare("SELECT action FROM lead_audit_log WHERE action='export_csv'").first();
    expect(log).toBeTruthy();
  });

  it('xuất Excel (.xlsx): chỉ admin, file zip hợp lệ, tiêu đề tiếng Việt, công thức chỉ là chữ', async () => {
    w = await makeWorker();
    await postQuote(w, validBody({ contact_name: '=HYPERLINK("http://evil")', company: 'Cty <A&B>' }));
    const staff = await loginAs(w, 'staff', STAFF_PW);
    expect((await w.fetch('/api/admin/leads/export.xlsx', { headers: staff.h() })).status).toBe(403);
    const admin = await loginAs(w, 'admin', ADMIN_PW);
    const r = await w.fetch('/api/admin/leads/export.xlsx', { headers: admin.h() });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('spreadsheetml');
    const buf = new Uint8Array(await r.arrayBuffer());
    expect([buf[0], buf[1]]).toEqual([0x50, 0x4b]); // "PK"
    const text = new TextDecoder().decode(buf);
    expect(text).toContain('Trạng thái');
    expect(text).toContain('Mới');
    expect(text).toContain('t="inlineStr"');
    expect(text).toContain('=HYPERLINK(&quot;http://evil&quot;)');
    expect(text).toContain('Cty &lt;A&amp;B&gt;');
    expect(text).not.toContain('<f>');
  });

  it('thống kê có lượt bấm Gọi/Zalo', async () => {
    w = await makeWorker();
    await w.fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: 'click_zalo', loc: 'fab_zalo', path: '/' }) });
    const admin = await loginAs(w, 'admin', ADMIN_PW);
    const d = await (await w.fetch('/api/admin/stats', { headers: admin.h() })).json() as { clicks: { byEvent: { k: string; total: number }[] } };
    expect(d.clicks.byEvent).toEqual([{ k: 'click_zalo', total: 1 }]);
  });

  it('xóa theo yêu cầu: chỉ admin, xóa cả lịch sử, có audit', async () => {
    w = await makeWorker();
    await postQuote(w, validBody());
    const staff = await loginAs(w, 'staff', STAFF_PW);
    expect((await w.fetch('/api/admin/leads/1', { method: 'DELETE', headers: staff.h() })).status).toBe(403);
    const admin = await loginAs(w, 'admin', ADMIN_PW);
    expect((await w.fetch('/api/admin/leads/1', { method: 'DELETE', headers: admin.h() })).status).toBe(200);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM lead_status_history').first<{ n: number }>())!.n).toBe(0);
    expect(await w.db.prepare("SELECT detail FROM lead_audit_log WHERE action='delete'").first()).toBeTruthy();
  });

  it('chống brute force đăng nhập: 429 sau 10 lần', async () => {
    w = await makeWorker();
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await w.fetch('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '7.7.7.7' }, body: 'u=admin&p=x', redirect: 'manual' })).status;
    expect(last).toBe(429);
  });
});
