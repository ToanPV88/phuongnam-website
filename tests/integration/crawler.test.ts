import { describe, it, expect, afterEach } from 'vitest';
import { makeWorker, loginAs, ADMIN_PW } from './helpers';

type W = Awaited<ReturnType<typeof makeWorker>>;
let w: W;
afterEach(async () => { await w?.mf.dispose(); });

const KEY = 'test-crawler-key-0123456789abcdef';
const BASE = '/api/internal/crawler/v1';
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const H = (extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...extra });
const make = (opts: Parameters<typeof makeWorker>[0] = {}) => makeWorker({ ...opts, vars: { CRAWLER_API_KEY: KEY, TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1', ...(opts.vars || {}) } });
const cargo = (id: string, over: Record<string, unknown> = {}) => ({
  external_id: id, lead_type: 'CARGO_REQUEST', title: `Cần xe chở máy móc Bình Dương ra Hà Nội gấp ${id}`,
  content: `Synthetic test: cần tìm xe tải 8 tấn chở máy móc từ Bình Dương ra Hà Nội, mã ${id}`,
  origin_province: 'Bình Dương', destination_province: 'Hà Nội', vehicle_capacity_tons: 8,
  posted_at: ago(1), source_url: `https://example.com/post/${id}`, contact_phone: '0900000000', ...over,
});
const imp = (items: unknown[], over: Record<string, unknown> = {}, source = 'demo-src') =>
  w.fetch(`${BASE}/leads/import`, { method: 'POST', headers: H(), body: JSON.stringify({ schema_version: '1.0', source_id: source, run_id: 'run-1', items, ...over }) });
const tg = () => w.calls.filter((c) => c.url.includes('api.telegram.org'));

describe('API crawler: xác thực, giới hạn', () => {
  it('chưa cấu hình khóa → 503; sai khóa → 401; đúng khóa → health', async () => {
    w = await makeWorker();
    expect((await w.fetch(`${BASE}/health`)).status).toBe(503);
    await w.mf.dispose();
    w = await make();
    expect((await w.fetch(`${BASE}/health`)).status).toBe(401);
    expect((await w.fetch(`${BASE}/health`, { headers: { Authorization: 'Bearer wrong-key-wrong-key-wrong-key' } })).status).toBe(401);
    const r = await w.fetch(`${BASE}/health`, { headers: H() });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, api_version: '1.0', limits: { max_batch: 100 } });
    // khóa admin/phiên đăng nhập không dùng được cho API crawler
    const a = await loginAs(w, 'admin', ADMIN_PW);
    expect((await w.fetch(`${BASE}/health`, { headers: { Cookie: a.cookie } })).status).toBe(401);
    expect((await w.fetch('/api/internal/crawler/v2/health', { headers: H() })).status).toBe(404);
  });

  it('lô quá lớn, sai schema_version, sai content-type', async () => {
    w = await make();
    expect((await imp(Array.from({ length: 101 }, (_, i) => cargo('x' + i)))).status).toBe(413);
    expect((await imp([cargo('a')], { schema_version: '2.0' })).status).toBe(422);
    expect((await w.fetch(`${BASE}/leads/import`, { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: 'x' })).status).toBe(415);
  });
});

describe('API crawler: nhập tin', () => {
  it('nhập 1 tin hàng tìm xe → lưu vào Tin cần xe, báo Telegram một lần, có SĐT trong Telegram', async () => {
    w = await make();
    const r = await imp([cargo('p1')]);
    expect(r.status).toBe(200);
    const d = await r.json() as Record<string, unknown>;
    expect(d).toMatchObject({ received_count: 1, inserted_count: 1, duplicate_count: 0, rejected_count: 0, retryable_count: 0, notification: { sent: 1 } });
    expect(tg()).toHaveLength(1);
    const text = JSON.parse(tg()[0].body).text as string;
    expect(text).toContain('Bình Dương → Hà Nội');
    expect(text).toContain('0900000000');
    const row = await w.db.prepare('SELECT source_key, external_id, lead_type, notify_state, alerted, details FROM watch_posts').first<Record<string, unknown>>();
    expect(row).toMatchObject({ source_key: 'demo-src', external_id: 'p1', lead_type: 'CARGO_REQUEST', notify_state: 'sent', alerted: 1 });
    // trang quản trị thấy tin với tên nguồn crawler
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const list = await (await w.fetch('/api/admin/watch/posts?status=NEW', { headers: { Cookie: a.cookie } })).json() as { items: { source: string }[] };
    expect(list.items[0].source).toBe('crawler: demo-src');
  });

  it('nhập lô nhiều tin; gửi lại (retry) không tạo tin mới, không báo lại; sửa nội dung → updated', async () => {
    w = await make();
    const items = [cargo('b1'), cargo('b2'), cargo('b3')];
    const d1 = await (await imp(items)).json() as Record<string, number>;
    expect(d1).toMatchObject({ received_count: 3, inserted_count: 3 });
    expect(tg()).toHaveLength(1); // gộp 1 tin Telegram
    const d2 = await (await imp(items)).json() as Record<string, number>;
    expect(d2).toMatchObject({ inserted_count: 0, duplicate_count: 3 });
    expect(tg()).toHaveLength(1);
    const d3 = await (await imp([{ ...cargo('b1'), content: 'Synthetic test: đã đổi, cần xe 10 tấn Bình Dương ra Hà Nội' }])).json() as Record<string, number>;
    expect(d3).toMatchObject({ updated_count: 1, inserted_count: 0 });
    expect(tg()).toHaveLength(1);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM watch_posts').first<{ n: number }>())!.n).toBe(3);
  });

  it('một phần lô lỗi: thiếu external_id, thiếu source_url bị loại, phần còn lại vẫn lưu', async () => {
    w = await make();
    const { external_id: _x, ...noId } = cargo('z');
    const d = await (await imp([noId, cargo('ok1'), { ...cargo('nourl'), source_url: null }, { ...cargo('badnum'), cargo_weight_kg: 'nhiều' }])).json() as { results: { status: string; code?: string; field?: string }[]; errors: unknown[]; rejected_count: number; inserted_count: number };
    expect(d.inserted_count).toBe(1);
    expect(d.rejected_count).toBe(3);
    expect(d.results.map((r) => r.code ?? r.status)).toEqual(['missing_external_id', 'inserted', 'missing_source_url', 'invalid_field']);
    expect(d.errors).toHaveLength(3);
    // lỗi không lộ nội dung tin
    expect(JSON.stringify(d.errors)).not.toContain('0900000000');
  });

  it('thiếu địa điểm, không rõ thời điểm đăng → lưu nhưng không báo; tin hết hạn / quá cũ → không lưu', async () => {
    w = await make();
    const d = await (await imp([
      cargo('noloc', { title: 'Cần xe chở hàng gấp', content: 'Synthetic: cần xe chở hàng gấp, liên hệ', origin_province: null, destination_province: null }),
      cargo('nodate', { posted_at: null }),
      cargo('exp', { expires_at: ago(2) }),
      cargo('old', { posted_at: ago(24 * 10) }),
    ])).json() as Record<string, number>;
    expect(d).toMatchObject({ inserted_count: 2, expired_count: 2 });
    expect(tg()).toHaveLength(0);
    const st = await w.db.prepare("SELECT external_id, notify_state FROM watch_posts ORDER BY external_id").all();
    expect(st.results).toEqual([{ external_id: 'nodate', notify_state: 'none' }, { external_id: 'noloc', notify_state: 'none' }]);
  });

  it('tin không rõ thời điểm đăng được báo nếu chủ DN bật CRAWLER_NOTIFY_UNDATED', async () => {
    w = await make({ vars: { CRAWLER_NOTIFY_UNDATED: 'true' } });
    await imp([cargo('nodate', { posted_at: null })]);
    expect(tg()).toHaveLength(1);
  });

  it('quảng cáo → không lưu (chỉ đếm), xe tìm hàng → lưu không báo; tin đăng lại ở nguồn khác → trùng', async () => {
    w = await make();
    const d = await (await imp([
      { external_id: 'ad1', lead_type: 'ADVERTISEMENT', title: 'Nhận vận chuyển hàng Bắc Nam giá rẻ', source_url: 'https://example.com/ad1', posted_at: ago(1) },
      { external_id: 'v1', lead_type: 'VEHICLE_AVAILABLE', title: 'Xe 8 tấn trống chiều về Hà Nội → TP.HCM', flags: ['RETURN_TRIP'], source_url: 'https://example.com/v1', posted_at: ago(1), origin_province: 'Hà Nội', destination_province: 'TP.HCM' },
      cargo('c1'),
    ])).json() as Record<string, number>;
    expect(d).toMatchObject({ filtered_count: 1, inserted_count: 2 });
    expect(tg()).toHaveLength(1);
    expect(JSON.parse(tg()[0].body).text).not.toContain('Xe 8 tấn trống');
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM watch_posts WHERE external_id = ?').bind('ad1').first<{ n: number }>())!.n).toBe(0);
    // cùng nội dung, nguồn khác, link khác → trùng theo dấu vân tay
    const d2 = await (await imp([{ ...cargo('c1'), external_id: 'other-99', source_url: 'https://other.example/xyz' }], {}, 'other-src')).json() as { duplicate_count: number; results: { code: string }[] };
    expect(d2.duplicate_count).toBe(1);
    expect(d2.results[0].code).toBe('same_content');
  });

  it('dry-run kiểm tra dữ liệu nhưng không ghi D1, không báo', async () => {
    w = await make();
    const d = await (await imp([cargo('d1')], { dry_run: true })).json() as Record<string, unknown>;
    expect(d).toMatchObject({ dry_run: true, inserted_count: 1 });
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM watch_posts').first<{ n: number }>())!.n).toBe(0);
    expect(tg()).toHaveLength(0);
  });

  it('nguồn example (dữ liệu giả lập) không bao giờ báo Telegram; production từ chối ghi dữ liệu thử', async () => {
    w = await make();
    const d = await (await imp([cargo('e1')], {}, 'example')).json() as Record<string, number>;
    expect(d.inserted_count).toBe(1);
    expect(tg()).toHaveLength(0);
    expect((await w.db.prepare('SELECT notify_state FROM watch_posts').first<{ notify_state: string }>())!.notify_state).toBe('test');
    await w.mf.dispose();
    w = await make({ vars: { ENVIRONMENT: 'production' } });
    expect((await imp([cargo('e1')], {}, 'example')).status).toBe(422);
    expect((await imp([cargo('e1')], { dry_run: true }, 'example')).status).toBe(200);
    expect((await w.db.prepare('SELECT COUNT(*) AS n FROM watch_posts').first<{ n: number }>())!.n).toBe(0);
  });
});

describe('API crawler: Telegram thất bại, gửi lại, không trùng', () => {
  it('Telegram lỗi rõ ràng → failed, lần bảo trì sau gửi lại đúng 1 lần; mất kết nối → unknown, không tự gửi lại', async () => {
    let mode: 'ok' | 'fail' | 'down' = 'fail';
    w = await make({ telegram: () => mode, vars: { TELEGRAM_TIMEOUT_MS: '300' } });
    const d = await (await imp([cargo('t1')])).json() as { notification: Record<string, number> };
    expect(d.notification.failed).toBe(1);
    expect((await w.db.prepare('SELECT notify_state FROM watch_posts').first<{ notify_state: string }>())!.notify_state).toBe('failed');
    // import lại (crawler retry) không gửi thêm và không tạo tin mới
    await imp([cargo('t1')]);
    expect(tg()).toHaveLength(1);
    mode = 'ok';
    const worker = await w.mf.getWorker();
    await worker.scheduled({ cron: '0 1,3,5,7,9,11,13,15,23 * * *', scheduledTime: new Date() });
    await new Promise((r) => setTimeout(r, 300));
    expect((await w.db.prepare('SELECT notify_state, notify_attempts FROM watch_posts').first())).toEqual({ notify_state: 'sent', notify_attempts: 2 });
    const sent = tg().length;
    await worker.scheduled({ cron: '0 1,3,5,7,9,11,13,15,23 * * *', scheduledTime: new Date() });
    await new Promise((r) => setTimeout(r, 300));
    expect(tg().length).toBe(sent);

    mode = 'down';
    await imp([cargo('t2')]);
    expect((await w.db.prepare("SELECT notify_state FROM watch_posts WHERE external_id = 't2'").first<{ notify_state: string }>())!.notify_state).toBe('unknown');
    mode = 'ok';
    const before = tg().length;
    await worker.scheduled({ cron: '0 1,3,5,7,9,11,13,15,23 * * *', scheduledTime: new Date() });
    await new Promise((r) => setTimeout(r, 300));
    expect(tg().length).toBe(before);
  });
});

describe('API crawler: lần chạy, checkpoint, theo dõi nguồn', () => {
  it('ghi lần chạy (idempotent theo run_id), checkpoint có phiên bản, xung đột khi 2 lần chạy cùng lúc', async () => {
    w = await make();
    const run = (body: Record<string, unknown>) => w.fetch(`${BASE}/runs`, { method: 'POST', headers: H(), body: JSON.stringify({ source_id: 'demo-src', run_id: 'gh-1', ...body }) });
    expect((await run({ status: 'running', started_at: ago(0.1) })).status).toBe(201);
    expect((await run({ status: 'success', finished_at: ago(0), stats: { fetched: 5, inserted: 2, duplicate: 3, expected_interval_minutes: 30 } })).status).toBe(200);
    expect((await w.db.prepare("SELECT COUNT(*) AS n FROM scan_runs WHERE kind = 'crawler'").first<{ n: number }>())!.n).toBe(1);
    expect((await w.fetch(`${BASE}/runs`, { method: 'POST', headers: H(), body: JSON.stringify({ source_id: 'khac', run_id: 'gh-1', status: 'running' }) })).status).toBe(409);

    const get = async () => (await w.fetch(`${BASE}/checkpoints?source_id=demo-src`, { headers: H() })).json() as Promise<{ version: number; checkpoint: unknown }>;
    expect(await get()).toMatchObject({ version: 0, checkpoint: null });
    const put = (ck: unknown, expected_version: number | null) => w.fetch(`${BASE}/checkpoints`, { method: 'POST', headers: H(), body: JSON.stringify({ source_id: 'demo-src', checkpoint: ck, expected_version, run_id: 'gh-1' }) });
    expect((await put({ cursor: 'p1' }, 0)).status).toBe(200);
    expect(await get()).toMatchObject({ version: 1, checkpoint: { cursor: 'p1' } });
    // lần chạy thứ hai đọc phiên bản cũ (0) → bị từ chối, không ghi đè
    const c = await put({ cursor: 'stale' }, 0);
    expect(c.status).toBe(409);
    expect(await c.json()).toMatchObject({ error: 'checkpoint_version_conflict', current_version: 1 });
    expect((await put({ big: 'x'.repeat(5000) }, 1)).status).toBe(413);

    const s = await (await w.fetch(`${BASE}/sources`, { headers: H() })).json() as { sources: Record<string, unknown>[] };
    expect(s.sources[0]).toMatchObject({ source_id: 'demo-src', last_status: 'success', checkpoint_version: 1, expected_interval_minutes: 30, success_rate_14d: 1 });
  });

  it('cảnh báo Telegram một lần khi nguồn liên tục 0 tin', async () => {
    w = await make();
    for (let i = 0; i < 3; i++) await w.fetch(`${BASE}/runs`, { method: 'POST', headers: H(), body: JSON.stringify({ source_id: 'zero-src', run_id: 'z' + i, status: 'success', finished_at: ago(0), stats: { fetched: 0 } }) });
    const worker = await w.mf.getWorker();
    for (let i = 0; i < 2; i++) {
      await worker.scheduled({ cron: '0 1,3,5,7,9,11,13,15,23 * * *', scheduledTime: new Date() });
      await new Promise((r) => setTimeout(r, 300));
    }
    const alerts = tg().filter((c) => JSON.parse(c.body).text.includes('Crawler cần kiểm tra'));
    expect(alerts).toHaveLength(1);
    expect(JSON.parse(alerts[0].body).text).toContain('zero-src');
  });
});
