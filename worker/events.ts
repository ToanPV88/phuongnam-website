import type { Env } from './env';
import { json } from './http';
import { todayVN } from '../src/lib/quote-validation';

const EVENTS = new Set(['click_call', 'click_zalo']);
const token = (v: unknown, max: number) => (typeof v === 'string' && /^[a-z0-9_\-/]+$/i.test(v) ? v.slice(0, max) : '');

/** POST /api/events: đếm lượt bấm Gọi/Zalo. Không lưu IP hay dữ liệu cá nhân; chỉ cộng dồn theo ngày. */
export async function handleEvent(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'forbidden_origin' }, 403);
  const len = Number(req.headers.get('content-length') || '0');
  if (len > 512) return json({ error: 'too_large' }, 413);
  let body: Record<string, unknown> = {};
  try { body = JSON.parse((await req.text()).slice(0, 512)); } catch { return json({ error: 'bad_request' }, 400); }
  const event = String(body.e || '');
  if (!EVENTS.has(event)) return json({ error: 'bad_event' }, 400);
  const loc = token(body.loc, 40) || 'inline';
  let path = token(body.path, 120) || '/';
  if (!path.startsWith('/')) path = '/';
  await env.DB.prepare(
    `INSERT INTO cta_clicks (day, event, cta_location, path, count) VALUES (?,?,?,?,1)
     ON CONFLICT(day, event, cta_location, path) DO UPDATE SET count = count + 1`,
  ).bind(todayVN(), event, loc, path).run();
  return new Response(null, { status: 204 });
}
