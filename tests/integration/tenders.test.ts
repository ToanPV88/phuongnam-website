import { describe, it, expect, afterEach } from 'vitest';
import { makeWorker, loginAs, ADMIN_PW } from './helpers';

type W = Awaited<ReturnType<typeof makeWorker>>;
let w: W;
afterEach(async () => { await w?.mf.dispose(); });

const LIST = `<a href="/saigon-coop-moi-thau-post1.html">Saigon Co-op thông báo mời thầu</a><a href="/truong-x-moi-thau-may-tinh-post2.html">Trường X mời thầu mua máy tính</a>`;
const A1 = `<meta property="og:title" content="Saigon Co-op thông báo mời thầu"><article>Gói thầu: Cung cấp dịch vụ vận chuyển hàng khô năm 2027. Thời điểm đóng thầu: 9 giờ, ngày 05/01/2027.</article>`;
const A2 = `<meta property="og:title" content="Trường X mời thầu"><article>Mua sắm máy tính để bàn.</article>`;
const feeds = { 'https://baodauthau.vn/robots.txt': 'User-agent: *\nDisallow: /tim-kiem', 'https://baodauthau.vn/thong-bao-moi-thau/': LIST, 'https://baodauthau.vn/saigon-coop-moi-thau-post1.html': A1, 'https://baodauthau.vn/truong-x-moi-thau-may-tinh-post2.html': A2 };

describe('Gói thầu', () => {
  it('quét: lưu cả 2 bài để không đọc lại, chỉ hiện + báo gói vận chuyển; lần 2 không đọc lại bài cũ', async () => {
    w = await makeWorker({ feeds, vars: { TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' } });
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const r = await (await w.fetch('/api/admin/tenders/scan', { method: 'POST', headers: a.h() })).json();
    expect(r).toEqual({ checked: 2, found: 1, error: null });
    const tg = w.calls.filter((c) => c.url.includes('api.telegram.org'));
    expect(tg).toHaveLength(1);
    expect(JSON.parse(tg[0].body).text).toContain('05/01/2027');
    const ua = w.calls.find((c) => c.url.endsWith('/thong-bao-moi-thau/'));
    expect(ua).toBeTruthy();
    const list = await (await w.fetch('/api/admin/tenders', { headers: a.h() })).json() as { items: { id: number; title: string; keywords: string }[] };
    expect(list.items).toHaveLength(1);
    expect(list.items[0].keywords).toBe('vận chuyển');
    const all = await (await w.fetch('/api/admin/tenders?all=1', { headers: a.h() })).json() as { items: unknown[] };
    expect(all.items).toHaveLength(2);
    const before = w.calls.length;
    await w.fetch('/api/admin/tenders/scan', { method: 'POST', headers: a.h() });
    expect(w.calls.slice(before).filter((c) => c.url.includes('-post')).length).toBe(0);
    expect((await w.fetch('/api/admin/tenders/' + list.items[0].id, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ status: 'FOLLOW' }) })).status).toBe(200);
  });

  it('robots.txt cấm thì không đọc danh sách', async () => {
    w = await makeWorker({ feeds: { ...feeds, 'https://baodauthau.vn/robots.txt': 'User-agent: *\nDisallow: /' } });
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const r = await (await w.fetch('/api/admin/tenders/scan', { method: 'POST', headers: a.h() })).json() as { error: string };
    expect(r.error).toContain('robots.txt');
    expect(w.calls.some((c) => c.url.endsWith('/thong-bao-moi-thau/'))).toBe(false);
  });

  it('lịch: ngoài giờ không quét; trong giờ quét rồi hẹn lượt kế tiếp 29–59 phút', async () => {
    w = await makeWorker({ feeds });
    const worker = await w.mf.getWorker();
    await worker.scheduled({ cron: '*/15 0-14 * * *', scheduledTime: new Date('2026-12-07T15:00:00Z') }); // 22:00 VN
    expect(await w.db.prepare("SELECT COUNT(*) AS n FROM scan_runs WHERE kind='tenders'").first('n')).toBe(0);
    await worker.scheduled({ cron: '*/15 0-14 * * *', scheduledTime: new Date('2026-12-07T02:00:00Z') }); // 9:00 VN
    let next: string | null = null;
    for (let i = 0; i < 30 && !next; i++) { next = await w.db.prepare("SELECT value FROM scan_state WHERE key='tenders_next_at'").first('value'); if (!next) await new Promise((ok) => setTimeout(ok, 100)); }
    expect(next).toBeTruthy();
    const gap = (Date.parse(next!) - Date.parse('2026-12-07T02:00:00Z')) / 60000;
    expect([29, 44, 59]).toContain(gap);
    expect(await w.db.prepare("SELECT COUNT(*) AS n FROM tenders WHERE matched=1").first('n')).toBe(1);
  });
});
