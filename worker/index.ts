import type { Env } from './env';
import { SECURITY_HEADERS, json, withHeaders } from './http';
import { handleCreateQuote } from './quotes';
import { handleEvent } from './events';
import { authMode, getSession, login, logoutCookie } from './auth';
import { handleAdminApi } from './admin-api';
import { handleCtvApi } from './ctv';
import { handlePublicMediaApi, serveMediaFile, servePublicGallery } from './media';
import { runPostScan } from './watch';
import { tenderTick, TENDER_CRON } from './tenders';
import { crawlerMaintenance, handleCrawlerApi } from './crawler-api';
import { ADMIN_CSP, ADMIN_CSS, ADMIN_JS, appPage, loginPage } from './admin-ui';

const html = (body: string, status = 200, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': ADMIN_CSP, ...extra } });

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;

  if (p === '/api/quotes') {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
    return handleCreateQuote(req, env, ctx);
  }
  if (p === '/api/events') {
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
    return handleEvent(req, env);
  }
  if (p.startsWith('/api/internal/crawler/')) {
    try {
      return await handleCrawlerApi(req, env, p);
    } catch (e) {
      console.error('crawler_api_error', String((e as Error)?.message).slice(0, 120));
      return json({ error: 'server_error', retryable: true }, 503);
    }
  }
  if (p.startsWith('/api/ctv/')) {
    try {
      return await handleCtvApi(req, env, ctx, p);
    } catch (e) {
      console.error('ctv_api_error', String((e as Error)?.message).slice(0, 120));
      return json({ error: 'server_error', message: 'Hệ thống tạm thời gián đoạn. Vui lòng thử lại sau.' }, 500);
    }
  }
  if (p === '/api/media') {
    if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' });
    return handlePublicMediaApi(req, env);
  }
  if (p.startsWith('/media/')) {
    try {
      return await serveMediaFile(req, env, p, async () => !!(await getSession(req, env)));
    } catch (e) {
      console.error('media_file_error', String((e as Error)?.message).slice(0, 120));
      return new Response('Server error', { status: 500 });
    }
  }
  if (p === '/hinh-anh-video') return Response.redirect(new URL('/hinh-anh-video/' + url.search, url).toString(), 301);
  if (p === '/hinh-anh-video/' && (req.method === 'GET' || req.method === 'HEAD')) return servePublicGallery(req, env);
  if (p === '/api/health') return json({ ok: true, env: env.ENVIRONMENT });

  if (p.startsWith('/api/admin/')) {
    const s = await getSession(req, env);
    if (!s) return json({ error: 'unauthorized' }, authMode(env) === 'disabled' ? 503 : 401);
    try {
      return await handleAdminApi(req, env, s, p);
    } catch (e) {
      console.error('admin_api_error', String((e as Error)?.message).slice(0, 120));
      return json({ error: 'server_error' }, 500);
    }
  }

  if (p === '/admin' || p.startsWith('/admin/')) {
    const extra = { 'X-Robots-Tag': 'noindex, nofollow' };
    if (p === '/admin/app.css') return new Response(ADMIN_CSS, { headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
    const mode = authMode(env);
    if (p === '/admin/login') {
      if (mode === 'access') return Response.redirect(new URL('/admin/', url).toString(), 302);
      if (req.method === 'POST') {
        const r = await login(req, env);
        if (r.ok) return new Response(null, { status: 303, headers: { Location: '/admin/', 'Set-Cookie': r.cookie, ...extra } });
        const msg = r.status === 429 ? 'Quá nhiều lần thử, vui lòng đợi 15 phút.' : r.status === 503 ? 'Chưa cấu hình xác thực.' : 'Sai tên đăng nhập hoặc mật khẩu.';
        return html(loginPage(msg, mode === 'disabled'), r.status, extra);
      }
      return html(loginPage('', mode === 'disabled'), mode === 'disabled' ? 503 : 200, extra);
    }
    const s = await getSession(req, env);
    if (p === '/admin/logout' && req.method === 'POST') {
      const form = await req.formData().catch(() => null);
      if (s && form?.get('csrf') !== s.csrf) return html('Forbidden', 403, extra);
      return new Response(null, { status: 303, headers: { Location: '/admin/login', 'Set-Cookie': logoutCookie, ...extra } });
    }
    if (!s) {
      if (mode === 'disabled') return html(loginPage('', true), 503, extra);
      if (mode === 'access') return html('Unauthorized', 401, extra);
      return new Response(null, { status: 302, headers: { Location: '/admin/login', ...extra } });
    }
    if (p === '/admin/app.js') return new Response(ADMIN_JS, { headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
    if (p === '/admin' || p === '/admin/' || p === '/admin/leads/' || p === '/admin/leads') return html(appPage(s.csrf, s.user, s.role), 200, extra);
    return html('Not found', 404, extra);
  }

  return env.ASSETS.fetch(req);
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    let res = await route(req, env, ctx);
    res = withHeaders(res, SECURITY_HEADERS);
    if (env.ENVIRONMENT !== 'production') res = withHeaders(res, { 'X-Robots-Tag': 'noindex, nofollow' });
    return res;
  },
  // Cron Trigger (wrangler.jsonc → triggers.crons):
  // - "0 1,3,...": quét tin cần xe 6:00–22:00 giờ VN, 2 tiếng/lần
  // - "*/15 0-14": gói thầu Báo Đấu thầu, 7:00–21:00 giờ VN, cách nhau ngẫu nhiên 30–60 phút (tenderTick tự quyết có chạy không)
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const origin = env.ADMIN_URL ? new URL(env.ADMIN_URL).origin : '';
    if (event.cron === TENDER_CRON) ctx.waitUntil(tenderTick(env, new Date(event.scheduledTime || Date.now()), origin).then((r) => console.log('tender_tick', JSON.stringify(r))));
    else {
      ctx.waitUntil(runPostScan(env, origin).then((r) => console.log('post_scan', JSON.stringify(r))));
      // crawler: gửi lại Telegram thất bại, cảnh báo nguồn ngừng chạy / 0 tin, dọn lần chạy cũ
      ctx.waitUntil(crawlerMaintenance(env, origin).then((r) => console.log('crawler_maint', JSON.stringify(r)), (e) => console.error('crawler_maint_error', String((e as Error)?.message).slice(0, 120))));
    }
  },
} satisfies ExportedHandler<Env>;
