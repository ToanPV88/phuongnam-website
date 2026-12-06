import type { Env } from './env';
import { json, nowIso, readJson } from './http';
import { randomRef, sha256Hex } from './crypto';
import { rateLimit } from './ratelimit';
import { verifyTurnstile } from './turnstile';
import { notifyNewLead } from './notify';
import { validateQuote } from '../src/lib/quote-validation';
import { sanitizeAttribution } from '../src/lib/attribution';

const IDEM_RE = /^[A-Za-z0-9-]{16,64}$/;
export const QUOTE_RATE_LIMIT = { limit: 5, windowSec: 600 };

export async function handleCreateQuote(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== url.host) return json({ error: 'forbidden_origin' }, 403);

  const body = await readJson(req);
  if (!body) return json({ error: 'bad_request', message: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  if (typeof body.website === 'string' && body.website.trim() !== '') return json({ error: 'bad_request' }, 400); // honeypot

  const idem = req.headers.get('idempotency-key') || (typeof body.idempotency_key === 'string' ? body.idempotency_key : '');
  if (!IDEM_RE.test(idem)) return json({ error: 'bad_request', message: 'Thiếu mã chống gửi trùng.' }, 400);

  const { ok, errors, value } = validateQuote(body);
  if (!ok) return json({ error: 'validation', errors }, 422);

  const attribution = sanitizeAttribution(body.attribution as Record<string, unknown> | undefined, url.host);
  const payloadHash = await sha256Hex(JSON.stringify(value));

  // Retry hợp lệ: cùng key + cùng nội dung → trả lại mã cũ (200), không cần Turnstile lần nữa (token chỉ dùng 1 lần).
  try {
    const existing = await env.DB.prepare('SELECT public_ref, payload_hash FROM quote_requests WHERE idempotency_key = ?')
      .bind(idem).first<{ public_ref: string; payload_hash: string }>();
    if (existing) {
      if (existing.payload_hash === payloadHash) return json({ ref: existing.public_ref, status: 'duplicate' }, 200);
      return json({ error: 'idempotency_conflict', message: 'Yêu cầu đã thay đổi, vui lòng tải lại trang và gửi lại.' }, 409);
    }
  } catch {
    return json({ error: 'unavailable', message: 'Hệ thống tạm thời không lưu được yêu cầu. Vui lòng gọi hotline hoặc Zalo.' }, 503);
  }

  const ip = req.headers.get('cf-connecting-ip') || '0.0.0.0';
  try {
    const limit = Number(env.QUOTE_RATE_LIMIT) > 0 ? Number(env.QUOTE_RATE_LIMIT) : QUOTE_RATE_LIMIT.limit;
    const allowed = await rateLimit(env.DB, 'quote', ip, env.RATE_LIMIT_SALT || 'pn', limit, QUOTE_RATE_LIMIT.windowSec);
    if (!allowed) return json({ error: 'rate_limited', message: 'Bạn đã gửi nhiều yêu cầu. Vui lòng thử lại sau ít phút hoặc gọi hotline.' }, 429, { 'Retry-After': '600' });
  } catch {
    return json({ error: 'unavailable', message: 'Hệ thống tạm thời không lưu được yêu cầu. Vui lòng gọi hotline hoặc Zalo.' }, 503);
  }

  const ts = await verifyTurnstile(env, body.turnstile_token, ip, idem);
  if (!ts.ok) {
    if (ts.reason === 'not_configured' || ts.reason === 'unavailable')
      return json({ error: 'unavailable', message: 'Không xác minh được chống spam. Vui lòng thử lại hoặc gọi hotline.' }, 503);
    return json({ error: 'captcha', message: 'Xác minh chống spam không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.' }, 403);
  }

  const now = nowIso();
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = randomRef();
    try {
      const row = await env.DB.prepare(
        `INSERT INTO quote_requests (public_ref, idempotency_key, payload_hash, pickup, dropoff, cargo_type, weight_kg, pieces, dimensions,
          load_type, pickup_date, phone, contact_name, company, vat, loading_help, multi_drop, notes, privacy_notice_version, status,
          entry_channel, utm_source, utm_medium, utm_campaign, referrer_host, landing_path, acquisition_channel, self_reported_source,
          customer_type, is_test, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'NEW','web_form',?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
      )
        .bind(
          ref, idem, payloadHash, value.pickup, value.dropoff, value.cargo_type, value.weight_kg, value.pieces, value.dimensions || null,
          value.load_type, value.pickup_date, value.phone, value.contact_name || null, value.company || null, value.vat,
          value.loading_help, value.multi_drop, value.notes || null, env.PRIVACY_NOTICE_VERSION || null,
          attribution.utm_source, attribution.utm_medium, attribution.utm_campaign, attribution.referrer_host, attribution.landing_path,
          attribution.acquisition_channel, value.self_reported_source,
          value.self_reported_source === 'khach-cu' ? 'returning' : 'unknown',
          env.ENVIRONMENT === 'production' ? 0 : 1, now, now,
        )
        .first<{ id: number }>();
      if (!row) throw new Error('no_row');
      await env.DB.prepare('INSERT INTO lead_status_history (lead_id, old_status, new_status, changed_by, created_at) VALUES (?, NULL, ?, ?, ?)')
        .bind(row.id, 'NEW', 'web_form', now).run();
      ctx.waitUntil(notifyNewLead(env, {
        id: row.id, public_ref: ref, cargo_type: value.cargo_type, acquisition_channel: attribution.acquisition_channel,
        pickup: value.pickup, dropoff: value.dropoff, phone: value.phone, contact_name: value.contact_name, pickup_date: value.pickup_date,
        is_test: env.ENVIRONMENT !== 'production',
      }, url.origin));
      return json({ ref, status: 'created' }, 201);
    } catch (e) {
      const msg = String((e as Error)?.message || e);
      if (msg.includes('UNIQUE') && msg.includes('idempotency_key')) {
        const ex = await env.DB.prepare('SELECT public_ref, payload_hash FROM quote_requests WHERE idempotency_key = ?').bind(idem)
          .first<{ public_ref: string; payload_hash: string }>().catch(() => null);
        if (ex && ex.payload_hash === payloadHash) return json({ ref: ex.public_ref, status: 'duplicate' }, 200);
        return json({ error: 'idempotency_conflict' }, 409);
      }
      if (msg.includes('UNIQUE') && msg.includes('public_ref')) continue; // va chạm mã, thử mã khác
      console.error('quote_insert_failed', msg.slice(0, 120)); // không log payload/PII
      return json({ error: 'unavailable', message: 'Hệ thống tạm thời không lưu được yêu cầu. Vui lòng gọi hotline hoặc Zalo.' }, 503);
    }
  }
  return json({ error: 'unavailable' }, 503);
}
