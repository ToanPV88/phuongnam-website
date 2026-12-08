import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { readFileSync, readdirSync } from 'node:fs';
import { pbkdf2Hash } from '../../worker/crypto';

let bundled: string | null = null;
async function bundle() {
  if (bundled) return bundled;
  const r = await build({ entryPoints: ['worker/index.ts'], bundle: true, format: 'esm', write: false, platform: 'neutral', target: 'es2022', mainFields: ['module', 'main'] });
  bundled = r.outputFiles[0].text;
  return bundled;
}

export const ADMIN_PW = 'admin-test-password-123';
export const STAFF_PW = 'staff-test-password-456';

export async function makeWorker(opts: { vars?: Record<string, string>; turnstile?: 'pass' | 'fail' | 'down'; webhook?: 'ok' | 'fail'; dbFail?: boolean; feeds?: Record<string, string>; noMedia?: boolean; telegram?: () => 'ok' | 'fail' | 'down'; assets?: (req: Request) => Response } = {}) {
  const users = JSON.stringify([
    { u: 'admin', h: await pbkdf2Hash(ADMIN_PW, 1000), role: 'admin' },
    { u: 'staff', h: await pbkdf2Hash(STAFF_PW, 1000), role: 'staff' },
  ]);
  const calls: { url: string; body: string }[] = [];
  const mf = new Miniflare({
    modules: true,
    script: await bundle(),
    compatibilityDate: '2026-07-01',
    d1Databases: { DB: 'test-db-' + Math.random().toString(36).slice(2), ...(opts.noMedia ? {} : { MEDIA_DB: 'test-media-' + Math.random().toString(36).slice(2) }) },
    serviceBindings: { ASSETS: opts.assets ?? (() => new Response('<html>asset</html>', { headers: { 'Content-Type': 'text/html' } })) },
    bindings: {
      ENVIRONMENT: 'staging',
      ALLOW_NO_TURNSTILE: 'false',
      TURNSTILE_SECRET_KEY: 'test-secret',
      PRIVACY_NOTICE_VERSION: 'test-v1',
      ADMIN_USERS: users,
      SESSION_SECRET: 'x'.repeat(40),
      RATE_LIMIT_SALT: 'salt',
      NOTIFY_WEBHOOK_URL: opts.webhook ? 'https://hooks.example.test/lead' : '',
      ...(opts.vars || {}),
    },
    outboundService: async (req: Request) => {
      const body = await req.text();
      calls.push({ url: req.url, body });
      if (req.url.includes('challenges.cloudflare.com')) {
        if (opts.turnstile === 'down') return new Response('err', { status: 500 });
        return Response.json({ success: (opts.turnstile ?? 'pass') === 'pass' });
      }
      if (req.url.includes('api.telegram.org') && opts.telegram) {
        const t = opts.telegram();
        if (t === 'down') await new Promise((r) => setTimeout(r, 2000)); // chậm hơn TELEGRAM_TIMEOUT_MS → không rõ kết quả
        if (t === 'fail') return Response.json({ ok: false }, { status: 502 });
      }
      if (req.url.includes('api.resend.com') || req.url.includes('api.telegram.org')) return Response.json({ id: 'x', ok: true });
      if (opts.feeds && req.url in opts.feeds) return new Response(opts.feeds[req.url], { headers: { 'Content-Type': 'application/atom+xml' } });
      if (req.url.includes('hooks.example.test')) return new Response('', { status: opts.webhook === 'fail' ? 500 : 200 });
      return new Response('blocked', { status: 599 });
    },
  });
  const db = await mf.getD1Database('DB');
  if (!opts.dbFail) {
    for (const f of readdirSync('migrations').filter((x) => x.endsWith('.sql')).sort()) {
      const sql = readFileSync('migrations/' + f, 'utf8').replace(/--.*$/gm, '');
      for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) await db.prepare(stmt).run();
    }
  }
  const mediaDb = opts.noMedia ? null : await mf.getD1Database('MEDIA_DB');
  if (mediaDb) {
    for (const f of readdirSync('migrations-media').filter((x) => x.endsWith('.sql')).sort()) {
      const sql = readFileSync('migrations-media/' + f, 'utf8').replace(/--.*$/gm, '');
      for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) await mediaDb.prepare(stmt).run();
    }
  }
  const fetchW = (path: string, init?: RequestInit) => mf.dispatchFetch('https://staging.example.test' + path, init as never) as unknown as Promise<Response>;
  return { mf, db, mediaDb, fetch: fetchW, calls };
}

export const validBody = (over: Record<string, unknown> = {}) => ({
  pickup: 'KCN Tân Tạo, TP.HCM', dropoff: 'Long Biên, Hà Nội', cargo_type: 'noi-that', phone: '0912345678',
  turnstile_token: 'tok', attribution: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'tuyen-hcm-hn', landing_path: '/' },
  ...over,
});
export const postQuote = (w: Awaited<ReturnType<typeof makeWorker>>, body: unknown, key = 'k-' + crypto.randomUUID(), ip = '1.2.3.4') =>
  w.fetch('/api/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'CF-Connecting-IP': ip, Origin: 'https://staging.example.test' }, body: JSON.stringify(body) });

export async function loginAs(w: Awaited<ReturnType<typeof makeWorker>>, u: string, p: string) {
  const r = await w.fetch('/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'CF-Connecting-IP': '9.9.9.9' }, body: `u=${u}&p=${encodeURIComponent(p)}`, redirect: 'manual' });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  const me = await w.fetch('/api/admin/me', { headers: { Cookie: cookie } });
  const { csrf } = (await me.json()) as { csrf: string };
  return { status: r.status, cookie, csrf, h: (extra: Record<string, string> = {}) => ({ Cookie: cookie, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json', Origin: 'https://staging.example.test', ...extra }) };
}
