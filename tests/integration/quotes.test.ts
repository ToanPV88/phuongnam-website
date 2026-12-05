import { afterEach, describe, expect, it } from 'vitest';
import { makeWorker, postQuote, validBody } from './helpers';

let w: Awaited<ReturnType<typeof makeWorker>>;
afterEach(async () => { await w?.mf.dispose(); });
const count = async () => (await w.db.prepare('SELECT COUNT(*) AS n FROM quote_requests').first<{ n: number }>())!.n;

describe('POST /api/quotes', () => {
  it('T02: lưu đúng một lead, trả mã tham chiếu 201, ghi nguồn', async () => {
    w = await makeWorker();
    const r = await postQuote(w, validBody());
    expect(r.status).toBe(201);
    const d = (await r.json()) as { ref: string };
    expect(d.ref).toMatch(/^PN-[A-Z2-9]{8}$/);
    const row = await w.db.prepare('SELECT * FROM quote_requests').first<Record<string, unknown>>();
    expect(row).toMatchObject({ phone: '+84912345678', status: 'NEW', acquisition_channel: 'paid_search', utm_campaign: 'tuyen-hcm-hn', is_test: 1, privacy_notice_version: 'test-v1', entry_channel: 'web_form' });
    expect(await count()).toBe(1);
    const h = await w.db.prepare('SELECT COUNT(*) AS n FROM lead_status_history').first<{ n: number }>();
    expect(h!.n).toBe(1);
  });

  it('T03: thiếu trường bắt buộc → 422, không lưu', async () => {
    w = await makeWorker();
    const r = await postQuote(w, validBody({ phone: '123', pickup: '' }));
    expect(r.status).toBe(422);
    const d = (await r.json()) as { errors: Record<string, string> };
    expect(Object.keys(d.errors)).toEqual(expect.arrayContaining(['phone', 'pickup']));
    expect(await count()).toBe(0);
  });

  it('T04: gửi lặp cùng key → 200 cùng mã, không tạo trùng; khác nội dung → 409', async () => {
    w = await makeWorker();
    const key = 'retry-key-1234567890';
    const a = await postQuote(w, validBody(), key);
    const [b, c] = await Promise.all([postQuote(w, validBody(), key), postQuote(w, validBody(), key)]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(c.status).toBe(200);
    const ra = ((await a.json()) as { ref: string }).ref;
    expect(((await b.json()) as { ref: string }).ref).toBe(ra);
    const d = await postQuote(w, validBody({ phone: '0987654321' }), key);
    expect(d.status).toBe(409);
    expect(await count()).toBe(1);
  });

  it('thiếu/sai idempotency key → 400', async () => {
    w = await makeWorker();
    expect((await postQuote(w, validBody(), 'short')).status).toBe(400);
  });

  it('T05: Turnstile sai → 403; dịch vụ Turnstile lỗi → 503; không lưu', async () => {
    w = await makeWorker({ turnstile: 'fail' });
    expect((await postQuote(w, validBody())).status).toBe(403);
    expect(await count()).toBe(0);
    await w.mf.dispose();
    w = await makeWorker({ turnstile: 'down' });
    expect((await postQuote(w, validBody())).status).toBe(503);
    expect(await count()).toBe(0);
  });

  it('T05: staging thiếu secret Turnstile → 503 (không mở cửa)', async () => {
    w = await makeWorker({ vars: { TURNSTILE_SECRET_KEY: '' } });
    expect((await postQuote(w, validBody())).status).toBe(503);
  });

  it('T05: giới hạn tần suất → 429 sau 5 yêu cầu/10 phút/IP', async () => {
    w = await makeWorker();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await postQuote(w, validBody({ phone: '09123456' + (10 + i) }), undefined, '5.5.5.5')).status);
    expect(codes.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(codes[5]).toBe(429);
    expect((await postQuote(w, validBody(), undefined, '6.6.6.6')).status).toBe(201);
  });

  it('honeypot và Origin lạ bị từ chối', async () => {
    w = await makeWorker();
    expect((await postQuote(w, validBody({ website: 'http://spam' }))).status).toBe(400);
    const r = await w.fetch('/api/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.test', 'Idempotency-Key': 'k-123456789012345678' }, body: JSON.stringify(validBody()) });
    expect(r.status).toBe(403);
    expect(await count()).toBe(0);
  });

  it('T06: D1 lỗi (chưa có bảng) → 503, không báo thành công', async () => {
    w = await makeWorker({ dbFail: true });
    const r = await postQuote(w, validBody());
    expect(r.status).toBe(503);
    expect(((await r.json()) as { ref?: string }).ref).toBeUndefined();
  });

  it('T07: webhook lỗi → lead vẫn còn, ghi notification_attempts failed, không chứa PII', async () => {
    w = await makeWorker({ webhook: 'fail' });
    expect((await postQuote(w, validBody())).status).toBe(201);
    await new Promise((r) => setTimeout(r, 300));
    expect(await count()).toBe(1);
    const n = await w.db.prepare('SELECT status, error_code FROM notification_attempts').first();
    expect(n).toMatchObject({ status: 'failed', error_code: 'http_500' });
    const hook = w.calls.find((c) => c.url.includes('hooks.example.test'))!;
    expect(hook.body).not.toContain('0912345678');
    expect(hook.body).not.toContain('84912345678');
  });

  it('T09: SQL injection trong input được lưu như văn bản', async () => {
    w = await makeWorker();
    const evil = "x'); DROP TABLE quote_requests;--";
    expect((await postQuote(w, validBody({ pickup: evil, contact_name: '<script>alert(1)</script>' }))).status).toBe(201);
    const row = await w.db.prepare('SELECT pickup FROM quote_requests').first<{ pickup: string }>();
    expect(row!.pickup).toBe(evil);
  });

  it('GET /api/quotes → 405; header bảo mật + noindex ở staging', async () => {
    w = await makeWorker();
    const r = await w.fetch('/api/quotes');
    expect(r.status).toBe(405);
    expect(r.headers.get('x-robots-tag')).toContain('noindex');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
