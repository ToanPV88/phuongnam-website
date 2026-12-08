import { describe, it, expect, afterEach } from 'vitest';
import { makeWorker, loginAs, ADMIN_PW, STAFF_PW } from './helpers';

type W = Awaited<ReturnType<typeof makeWorker>>;
let w: W;
afterEach(async () => { await w?.mf.dispose(); });

const FEED = 'https://feeds.example.test/alerts.xml';
const atom = (entries: [string, string][]) => `<?xml version="1.0"?><feed>${entries.map(([t, u]) => `<entry><title type="html">${t}</title><link href="https://www.google.com/url?rct=j&amp;url=${encodeURIComponent(u)}&amp;ct=ga"/><content type="html">${t}</content><published>2026-12-06T01:00:00Z</published></entry>`).join('')}</feed>`;

describe('Tin cần xe', () => {
  it('quét nguồn RSS, lưu tin cần xe, báo Telegram tin đúng tuyến, không lưu trùng', async () => {
    w = await makeWorker({
      vars: { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' },
      feeds: { [FEED]: atom([
        ['Cần tìm xe chở máy móc từ Bình Dương ra Hà Nội gấp', 'https://raovat.example.vn/1?utm_source=a'],
        ['Nhận vận chuyển hàng Sài Gòn Hà Nội giá rẻ', 'https://raovat.example.vn/2'],
        ['Cần xe chở hàng Hải Phòng đi Lào Cai', 'https://raovat.example.vn/3'],
        ['Thời tiết hôm nay', 'https://news.example.vn/4'],
      ]) },
    });
    const a = await loginAs(w, 'admin', ADMIN_PW);
    expect((await w.fetch('/api/admin/watch/sources', { method: 'POST', headers: a.h(), body: JSON.stringify({ name: 'GA', url: FEED }) })).status).toBe(201);
    const r1 = await (await w.fetch('/api/admin/watch/scan', { method: 'POST', headers: a.h() })).json() as Record<string, unknown>;
    expect(r1).toMatchObject({ checked: 4, found: 2, alerted: 1, error: null });
    const tg = w.calls.filter((c) => c.url.includes('api.telegram.org'));
    expect(tg).toHaveLength(1);
    expect(JSON.parse(tg[0].body).text).toContain('TP.HCM → Hà Nội');
    expect(JSON.parse(tg[0].body).text).toContain('https://raovat.example.vn/1');
    // lần 2: không có tin mới, không báo lại
    const r2 = await (await w.fetch('/api/admin/watch/scan', { method: 'POST', headers: a.h() })).json() as Record<string, unknown>;
    expect(r2).toMatchObject({ found: 0, alerted: 0 });
    const list = await (await w.fetch('/api/admin/watch/posts?status=NEW', { headers: a.h() })).json() as { items: { id: number; route: string | null }[]; runs: unknown[]; sources: { last_status: string }[] };
    expect(list.items).toHaveLength(2);
    expect(list.runs).toHaveLength(2);
    expect(list.sources[0].last_status).toContain('ok');
    const top = list.items.find((x) => x.route)!;
    const d = await (await w.fetch('/api/admin/watch/posts/' + top.id, { headers: a.h() })).json() as { drafts: { text: string }[] };
    expect(d.drafts[0].text).toContain('TP.HCM → Hà Nội');
    expect((await w.fetch('/api/admin/watch/posts/' + top.id, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ status: 'REPLIED' }) })).status).toBe(200);
    // tin bị loại được lưu lại để xem, có lý do, không trùng; kéo nhầm vào danh sách được
    expect(r1).toMatchObject({ rejected: 2 });
    const rj = await (await w.fetch('/api/admin/watch/rejects', { headers: a.h() })).json() as { items: { id: number; url: string; reason: string }[]; summary: { reason: string; n: number }[] };
    expect(rj.items).toHaveLength(2);
    expect(rj.items.find((x) => x.url.endsWith('/2'))!.reason).toContain('quảng cáo');
    expect(rj.items.find((x) => x.url.endsWith('/4'))!.reason).toContain('Không có ý cần xe');
    const k = await w.fetch('/api/admin/watch/rejects/' + rj.items[0].id + '/keep', { method: 'POST', headers: a.h() });
    expect(k.status).toBe(200);
    const after = await (await w.fetch('/api/admin/watch/rejects', { headers: a.h() })).json() as { items: unknown[] };
    expect(after.items).toHaveLength(1);
    const list2 = await (await w.fetch('/api/admin/watch/posts?status=ALL', { headers: a.h() })).json() as { items: unknown[] };
    expect(list2.items).toHaveLength(3);
  });

  it('lịch quét (Cron Trigger) chạy cùng logic', async () => {
    w = await makeWorker({ feeds: { [FEED]: atom([['Cần xe ghép hàng nội thất HCM đi Đà Nẵng', 'https://a.example.vn/9']]) } });
    await w.db.prepare("INSERT INTO watch_sources (name, url, created_at) VALUES ('x', ?, '2026-12-06')").bind(FEED).run();
    const worker = await w.mf.getWorker();
    await worker.scheduled({ cron: '0 1 * * *' });
    // waitUntil: chờ ghi xong
    for (let i = 0; i < 20; i++) { const r = await w.db.prepare('SELECT finished_at FROM scan_runs').first<{ finished_at: string | null }>(); if (r?.finished_at) break; await new Promise((ok) => setTimeout(ok, 100)); }
    const p = await w.db.prepare('SELECT route FROM watch_posts').first<{ route: string }>();
    expect(p?.route).toBe('TP.HCM → miền Trung');
  });

  it('dán tin tay: chấm điểm + soạn trả lời; nhân viên không thêm được nguồn', async () => {
    w = await makeWorker();
    const st = await loginAs(w, 'staff', STAFF_PW);
    const r = await w.fetch('/api/admin/watch/analyze', { method: 'POST', headers: st.h(), body: JSON.stringify({ text: 'Ai có xe chở 3 tấn hàng khô từ Cần Thơ lên Sài Gòn không ạ', save: true }) });
    const d = await r.json() as { score: number; route: string; drafts: unknown[]; id: number };
    expect(d.route).toBe('miền Tây → TP.HCM');
    expect(d.drafts).toHaveLength(2);
    expect(d.id).toBeGreaterThan(0);
    expect((await w.fetch('/api/admin/watch/sources', { method: 'POST', headers: st.h(), body: JSON.stringify({ url: FEED }) })).status).toBe(403);
    expect((await w.fetch('/api/admin/watch/analyze', { method: 'POST', body: '{}' })).status).toBe(401);
  });
});

describe('Khách tiềm năng', () => {
  it('nhập CSV, chấm điểm, soạn tin, không liên hệ thì xóa SĐT và không nạp lại', async () => {
    w = await makeWorker();
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const csv = 'Tên công ty,SĐT,Website,Ngành,Tỉnh\nCông ty TNHH Nội thất An Bình,+84 909 123 456,anbinh.vn,,Bình Dương\nCông ty Vận tải Q,0909000000,,,TP HCM\n,0909,,,\n';
    const imp = await (await w.fetch('/api/admin/prospects/import', { method: 'POST', headers: a.h(), body: JSON.stringify({ csv }) })).json() as { imported: number; skipped: number };
    expect(imp).toEqual({ imported: 1, skipped: 2 });
    const list = await (await w.fetch('/api/admin/prospects', { headers: a.h() })).json() as { items: { id: number; province: string; industry: string; phone: string; score: number }[] };
    expect(list.items[0]).toMatchObject({ province: 'ho-chi-minh', industry: 'noi-that', phone: '0909123456' });
    const id = list.items[0].id;
    const det = await (await w.fetch('/api/admin/prospects/' + id, { headers: a.h() })).json() as { drafts: { channel: string; text: string }[] };
    expect(det.drafts.map((d) => d.channel)).toEqual(['Gọi điện', 'Zalo / tin nhắn', 'Email']);
    expect(det.drafts[1].text).toContain('Công ty TNHH Nội thất An Bình');
    await w.fetch('/api/admin/prospects/' + id, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ status: 'DO_NOT_CONTACT' }) });
    // nhập lại cùng dữ liệu: vẫn không có SĐT
    await w.fetch('/api/admin/prospects/import', { method: 'POST', headers: a.h(), body: JSON.stringify({ csv }) });
    const row = await w.db.prepare('SELECT phone, status FROM prospects WHERE id = ?').bind(id).first();
    expect(row).toEqual({ phone: null, status: 'DO_NOT_CONTACT' });
    const after = await (await w.fetch('/api/admin/prospects', { headers: a.h() })).json() as { total: number };
    expect(after.total).toBe(0);
  });
});
