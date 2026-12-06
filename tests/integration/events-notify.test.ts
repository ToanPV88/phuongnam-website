import { describe, it, expect, afterEach } from 'vitest';
import { makeWorker, validBody } from './helpers';

type W = Awaited<ReturnType<typeof makeWorker>>;
let w: W;
afterEach(async () => { await w?.mf.dispose(); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  w.fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('đếm lượt bấm Gọi/Zalo', () => {
  it('cộng dồn theo ngày/vị trí, không lưu PII', async () => {
    w = await makeWorker();
    expect((await post('/api/events', { e: 'click_call', loc: 'fab_call', path: '/dich-vu/' })).status).toBe(204);
    expect((await post('/api/events', { e: 'click_call', loc: 'fab_call', path: '/dich-vu/' })).status).toBe(204);
    expect((await post('/api/events', { e: 'click_zalo', loc: 'mbar_zalo', path: '/' })).status).toBe(204);
    const rows = await w.db.prepare('SELECT event, cta_location, path, count FROM cta_clicks ORDER BY event').all();
    expect(rows.results).toEqual([
      { event: 'click_call', cta_location: 'fab_call', path: '/dich-vu/', count: 2 },
      { event: 'click_zalo', cta_location: 'mbar_zalo', path: '/', count: 1 },
    ]);
  });
  it('từ chối sự kiện lạ, origin khác, dữ liệu rác', async () => {
    w = await makeWorker();
    expect((await post('/api/events', { e: 'drop_table' })).status).toBe(400);
    expect((await post('/api/events', { e: 'click_call' }, { Origin: 'https://evil.example' })).status).toBe(403);
    expect((await post('/api/events', { e: 'click_call', loc: "x'); DROP", path: '?phone=0912345678' })).status).toBe(204);
    const r = await w.db.prepare('SELECT cta_location, path FROM cta_clicks').first();
    expect(r).toEqual({ cta_location: 'inline', path: '/' });
    expect((await w.fetch('/api/events')).status).toBe(405);
  });
});

describe('báo lead mới qua email / Telegram', () => {
  it('gửi email Resend và Telegram có SĐT, webhook vẫn không có SĐT', async () => {
    w = await makeWorker({ webhook: 'ok', vars: { RESEND_API_KEY: 're_test', NOTIFY_EMAIL_TO: 'owner@example.test', TELEGRAM_BOT_TOKEN: 'tg', TELEGRAM_CHAT_ID: '123' } });
    const r = await post('/api/quotes', validBody(), { 'Idempotency-Key': crypto.randomUUID() });
    expect(r.status).toBe(201);
    await new Promise((res) => setTimeout(res, 400));
    const email = w.calls.find((c) => c.url.includes('api.resend.com'))!;
    expect(email).toBeTruthy();
    const eb = JSON.parse(email.body);
    expect(eb.to).toEqual(['owner@example.test']);
    expect(eb.subject).toContain('[TEST]');
    expect(eb.text).toContain('+84912345678');
    expect(w.calls.find((c) => c.url.includes('api.telegram.org'))!.body).toContain('+84912345678');
    expect(w.calls.find((c) => c.url.includes('hooks.example.test'))!.body).not.toContain('912345678');
    const n = await w.db.prepare("SELECT channel, status FROM notification_attempts ORDER BY channel").all();
    expect(n.results).toEqual([{ channel: 'email', status: 'sent' }, { channel: 'telegram', status: 'sent' }, { channel: 'webhook', status: 'sent' }]);
  });
  it('không cấu hình → không gửi gì', async () => {
    w = await makeWorker();
    expect((await post('/api/quotes', validBody(), { 'Idempotency-Key': crypto.randomUUID() })).status).toBe(201);
    await new Promise((res) => setTimeout(res, 200));
    expect(w.calls.filter((c) => /resend|telegram/.test(c.url))).toHaveLength(0);
  });
});
