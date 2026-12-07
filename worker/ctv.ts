// API cộng tác viên (CTV) giới thiệu khách: /api/ctv/*
// Chỉ trả thưởng khi chuyến đã chạy xong và khách đã trả cước. Không log PII.
import type { Env } from './env';
import { json, nowIso, readJson } from './http';
import { b64url, encryptBytes, encryptText, fromB64url, hmacSign, hmacVerify, pbkdf2Hash, pbkdf2Verify } from './crypto';
import { rateLimit } from './ratelimit';
import { verifyTurnstile } from './turnstile';
import { notifyCtv } from './notify';
import {
  CANCEL_REASONS, CTV_DEFAULTS, NEEDED_WHEN, REFERRAL_STATUSES, VEHICLE_HINTS, pitFor, reputation, shouldLock,
  validateKyc, validateReferral, validateRegister, type CtvSettings,
} from '../src/lib/ctv';
import { todayVN, normalizeVnPhone } from '../src/lib/quote-validation';

const COOKIE = 'pn_ctv';
const TTL = 30 * 86400;
const PW_ITER = 25_000;
export const CTV_CONSENT_VERSION = 'ctv-v1-2026-12-07';
const REF_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = (prefix: string, n = 6) => prefix + [...crypto.getRandomValues(new Uint8Array(n))].map((b) => REF_ALPHA[b % REF_ALPHA.length]).join('');

// ---------- Cấu hình ----------
export async function getSettings(db: D1Database): Promise<CtvSettings> {
  const rows = await db.prepare('SELECT key, value FROM ctv_settings').all<{ key: string; value: string }>();
  const out = { ...CTV_DEFAULTS } as CtvSettings;
  for (const r of rows.results) {
    if (!(r.key in CTV_DEFAULTS)) continue;
    const def = (CTV_DEFAULTS as Record<string, unknown>)[r.key];
    if (typeof def === 'number') { const n = Number(r.value); if (Number.isFinite(n) && n >= 0) (out as Record<string, unknown>)[r.key] = n; }
    else (out as Record<string, unknown>)[r.key] = r.value;
  }
  return out;
}

// ---------- Phiên đăng nhập CTV ----------
function cookieOf(req: Request): string {
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === COOKIE) return part.slice(i + 1).trim();
  }
  return '';
}
export interface Affiliate { id: number; code: string; full_name: string; phone: string; zalo: string | null; status: string; lock_reason: string | null; session_version: number; is_test: number; created_at: string }
async function session(req: Request, env: Env): Promise<Affiliate | null> {
  if (!env.SESSION_SECRET) return null;
  const raw = cookieOf(req);
  const [data, sig] = raw.split('.');
  if (!data || !sig || !(await hmacVerify(env.SESSION_SECRET, 'ctv:' + data, sig))) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(data))) as { a: number; v: number; exp: number };
    if (!(p.exp > Math.floor(Date.now() / 1000))) return null;
    const a = await env.DB.prepare('SELECT id, code, full_name, phone, zalo, status, lock_reason, session_version, is_test, created_at FROM ctv_affiliates WHERE id = ?').bind(p.a).first<Affiliate>();
    if (!a || a.session_version !== p.v || a.status === 'CLOSED') return null;
    return a;
  } catch { return null; }
}
async function sessionCookie(req: Request, env: Env, a: { id: number; session_version: number }) {
  const data = b64url(new TextEncoder().encode(JSON.stringify({ a: a.id, v: a.session_version, exp: Math.floor(Date.now() / 1000) + TTL })));
  const sig = await hmacSign(env.SESSION_SECRET!, 'ctv:' + data);
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${data}.${sig}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${TTL}${secure}`;
}
const clearCookie = `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;

// ---------- Số liệu ----------
const BAD_REASONS = Object.entries(CANCEL_REASONS).filter(([, v]) => v.bad).map(([k]) => k);
export async function outcomeCounts(db: D1Database, affId: number) {
  const r = await db.prepare(
    `SELECT SUM(status = 'COMPLETED') AS completed, SUM(status = 'SPAM') AS spam,
       SUM(status = 'CANCELLED' AND cancel_reason IN (${BAD_REASONS.map(() => '?').join(',')})) AS bad,
       SUM(status IN ('COMPLETED','CANCELLED','SPAM')) AS resolved, COUNT(*) AS total
     FROM ctv_referrals WHERE affiliate_id = ?`,
  ).bind(...BAD_REASONS, affId).first<Record<string, number | null>>();
  const n = (k: string) => Number(r?.[k] || 0);
  return { completed: n('completed'), spam: n('spam'), bad: n('bad'), resolved: n('resolved'), total: n('total') };
}
export async function balances(db: D1Database, affId: number) {
  const r = await db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount_vnd END), 0) AS pending,
       COALESCE(SUM(CASE WHEN status = 'AVAILABLE' AND payout_id IS NULL THEN amount_vnd END), 0) AS available,
       COALESCE(SUM(CASE WHEN status = 'AVAILABLE' AND payout_id IS NOT NULL THEN amount_vnd END), 0) AS processing,
       COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount_vnd END), 0) AS paid,
       COUNT(CASE WHEN status != 'VOID' THEN 1 END) AS earning_count
     FROM ctv_earnings WHERE affiliate_id = ?`,
  ).bind(affId).first<{ pending: number; available: number; processing: number; paid: number; earning_count: number }>();
  return r ?? { pending: 0, available: 0, processing: 0, paid: 0, earning_count: 0 };
}
/** Gọi sau mỗi lần đổi trạng thái đơn: khóa tài khoản nếu hơn một nửa số đơn có kết quả là đơn xấu/rác. */
export async function maybeAutoLock(env: Env, affId: number): Promise<boolean> {
  const [c, s] = await Promise.all([outcomeCounts(env.DB, affId), getSettings(env.DB)]);
  if (!shouldLock(c, s)) return false;
  const r = await env.DB.prepare(`UPDATE ctv_affiliates SET status = 'LOCKED', lock_reason = ?, updated_at = ? WHERE id = ? AND status = 'ACTIVE'`)
    .bind('Tự khóa: hơn một nửa số đơn không liên lạc được, khách không biết người giới thiệu hoặc là đơn rác', nowIso(), affId).run();
  if (r.meta.changes) await ctvAudit(env, 'system', 'auto_lock', affId, null, `${c.spam + c.bad}/${c.resolved}`);
  return !!r.meta.changes;
}
export async function ctvAudit(env: Env, actor: string, action: string, affId: number | null, refId: number | null, detail?: string) {
  await env.DB.prepare('INSERT INTO ctv_audit (actor, action, affiliate_id, referral_id, detail, created_at) VALUES (?,?,?,?,?,?)')
    .bind(actor, action, affId, refId, detail ?? null, nowIso()).run();
}

/** Số đã có trong hệ thống: khách cũ, đơn web/đơn giới thiệu trong N ngày, hoặc đã được giới thiệu thành công trước đây. */
async function isDuplicate(db: D1Database, phone: string, taxId: string, days: number): Promise<boolean> {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const checks: D1PreparedStatement[] = [
    db.prepare(`SELECT 1 FROM ctv_referrals WHERE customer_phone = ? AND (status = 'COMPLETED' OR (created_at >= ? AND status != 'SPAM')) LIMIT 1`).bind(phone, since),
    db.prepare(`SELECT 1 FROM quote_requests WHERE phone = ? AND (status = 'WON' OR (created_at >= ? AND status != 'SPAM')) LIMIT 1`).bind(phone, since),
    db.prepare('SELECT 1 FROM ctv_known_customers WHERE phone = ? LIMIT 1').bind(phone),
  ];
  if (taxId) {
    checks.push(db.prepare(`SELECT 1 FROM ctv_referrals WHERE customer_tax_id = ? AND (status = 'COMPLETED' OR (created_at >= ? AND status != 'SPAM')) LIMIT 1`).bind(taxId, since));
    checks.push(db.prepare('SELECT 1 FROM ctv_known_customers WHERE tax_id = ? LIMIT 1').bind(taxId));
  }
  const res = await db.batch(checks);
  return res.some((r) => r.results.length > 0);
}

const sameOrigin = (req: Request) => {
  const o = req.headers.get('origin');
  return !o || new URL(o).host === new URL(req.url).host;
};
const unavailable = () => json({ error: 'unavailable', message: 'Hệ thống tạm thời gián đoạn. Vui lòng thử lại sau hoặc gọi hotline.' }, 503);

export async function handleCtvApi(req: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  const m = req.method;
  if (m !== 'GET' && !sameOrigin(req)) return json({ error: 'forbidden_origin' }, 403);
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return unavailable();
  const ip = req.headers.get('cf-connecting-ip') || '0.0.0.0';
  const salt = env.RATE_LIMIT_SALT || 'pn';
  const origin = new URL(req.url).origin;

  // Thông tin chương trình công khai: bảng mức thưởng do chủ doanh nghiệp nhập.
  if (path === '/api/ctv/program' && m === 'GET') {
    const [s, tiers] = await Promise.all([
      getSettings(env.DB),
      env.DB.prepare('SELECT vehicle_label, route_label, amount_vnd FROM ctv_reward_tiers WHERE active = 1 ORDER BY sort, id').all(),
    ]);
    return json({
      tiers: tiers.results, recurring_bonus_vnd: s.recurring_bonus_vnd, recurring_months: s.recurring_months,
      min_payout_vnd: s.min_payout_vnd, pit_threshold_vnd: s.pit_threshold_vnd, pit_rate: s.pit_rate, payout_note: s.payout_note,
      daily_limit_new: s.daily_limit_new, dup_days: s.dup_days,
    }, 200, { 'Cache-Control': 'public, max-age=300' });
  }

  if (path === '/api/ctv/register' && m === 'POST') {
    const body = await readJson(req);
    if (!body) return json({ error: 'bad_request' }, 400);
    if (typeof body.website === 'string' && body.website.trim()) return json({ error: 'bad_request' }, 400);
    const { ok, errors, value } = validateRegister(body);
    if (!ok) return json({ error: 'validation', errors }, 422);
    if (!(await rateLimit(env.DB, 'ctv_reg', ip, salt, 5, 3600))) return json({ error: 'rate_limited', message: 'Bạn thao tác quá nhiều, vui lòng thử lại sau.' }, 429);
    const ts = await verifyTurnstile(env, body.turnstile_token, ip, 'ctv-reg-' + value.phone);
    if (!ts.ok) return json({ error: 'captcha', message: 'Xác minh chống spam chưa hợp lệ. Vui lòng thử lại.' }, ts.reason === 'not_configured' || ts.reason === 'unavailable' ? 503 : 403);
    const exists = await env.DB.prepare('SELECT 1 FROM ctv_affiliates WHERE phone = ?').bind(value.phone).first();
    if (exists) return json({ error: 'validation', errors: { phone: 'Số này đã đăng ký. Hãy đăng nhập, hoặc gọi công ty nếu quên mật khẩu.' } }, 409);
    const hash = await pbkdf2Hash(value.password, PW_ITER);
    const now = nowIso();
    for (let i = 0; i < 3; i++) {
      const c = code('CTV-', 5);
      try {
        const row = await env.DB.prepare(
          `INSERT INTO ctv_affiliates (code, full_name, phone, zalo, password_hash, consent_version, consent_at, is_test, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id, session_version`,
        ).bind(c, value.full_name, value.phone, value.zalo || null, hash, CTV_CONSENT_VERSION, now, env.ENVIRONMENT === 'production' ? 0 : 1, now, now)
          .first<{ id: number; session_version: number }>();
        await ctvAudit(env, 'ctv:' + c, 'register', row!.id, null);
        ctx.waitUntil(notifyCtv(env, `🤝 Cộng tác viên mới đăng ký\nMã: ${c}\nTên: ${value.full_name}\nSĐT: ${value.phone}`, env.ENVIRONMENT !== 'production'));
        return json({ ok: true, code: c }, 201, { 'Set-Cookie': await sessionCookie(req, env, row!) });
      } catch (e) {
        const msg = String((e as Error)?.message || e);
        if (msg.includes('UNIQUE') && msg.includes('code')) continue;
        if (msg.includes('UNIQUE') && msg.includes('phone')) return json({ error: 'validation', errors: { phone: 'Số này đã đăng ký.' } }, 409);
        console.error('ctv_register_failed', msg.slice(0, 120));
        return unavailable();
      }
    }
    return unavailable();
  }

  if (path === '/api/ctv/login' && m === 'POST') {
    const body = await readJson(req);
    if (!body) return json({ error: 'bad_request' }, 400);
    const phone = normalizeVnPhone(body.phone) || '';
    const pw = typeof body.password === 'string' ? body.password.slice(0, 128) : '';
    if (!(await rateLimit(env.DB, 'ctv_login', ip, salt, 10, 900)) || (phone && !(await rateLimit(env.DB, 'ctv_login_p', phone, salt, 10, 900))))
      return json({ error: 'rate_limited', message: 'Quá nhiều lần thử, vui lòng đợi 15 phút.' }, 429);
    const a = phone ? await env.DB.prepare('SELECT id, password_hash, session_version, status FROM ctv_affiliates WHERE phone = ?').bind(phone)
      .first<{ id: number; password_hash: string; session_version: number; status: string }>() : null;
    const valid = a ? await pbkdf2Verify(pw, a.password_hash) : await pbkdf2Verify(pw, 'pbkdf2$25000$AAAAAAAAAAAAAAAAAAAAAA$AAAA');
    if (!a || !valid || a.status === 'CLOSED') return json({ error: 'invalid', message: 'Sai số điện thoại hoặc mật khẩu.' }, 401);
    await env.DB.prepare('UPDATE ctv_affiliates SET last_login_at = ? WHERE id = ?').bind(nowIso(), a.id).run();
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(req, env, a) });
  }

  if (path === '/api/ctv/logout' && m === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });

  // ---------- Từ đây cần đăng nhập ----------
  const me = await session(req, env);
  if (!me) return json({ error: 'unauthorized' }, 401, { 'Set-Cookie': clearCookie });

  if (path === '/api/ctv/me' && m === 'GET') {
    const [s, c, bal, refs, pays, kyc, today] = await Promise.all([
      getSettings(env.DB), outcomeCounts(env.DB, me.id), balances(env.DB, me.id),
      env.DB.prepare(`SELECT r.ref, r.customer_phone, r.customer_name, r.pickup, r.dropoff, r.cargo, r.status, r.cancel_reason, r.cancel_note, r.reward_vnd, r.created_at, r.updated_at,
          (SELECT COALESCE(SUM(amount_vnd),0) FROM ctv_earnings e WHERE e.referral_id = r.id AND e.status = 'PENDING') AS pending_vnd,
          (SELECT COALESCE(SUM(amount_vnd),0) FROM ctv_earnings e WHERE e.referral_id = r.id AND e.status IN ('AVAILABLE','PAID')) AS released_vnd
        FROM ctv_referrals r WHERE r.affiliate_id = ? ORDER BY r.id DESC LIMIT 200`).bind(me.id).all(),
      env.DB.prepare(`SELECT period, gross_vnd, pit_vnd, net_vnd, status, paid_at FROM ctv_payouts WHERE affiliate_id = ? AND status != 'CANCELLED' ORDER BY id DESC LIMIT 24`).bind(me.id).all(),
      env.DB.prepare('SELECT full_name_on_id, cccd_last4, bank_name, bank_last4, account_holder, status, reject_note, submitted_at FROM ctv_kyc WHERE affiliate_id = ?').bind(me.id).first(),
      dailyCount(env.DB, me.id),
    ]);
    const isNew = c.completed < s.new_until_completed;
    return json({
      profile: { code: me.code, full_name: me.full_name, phone: me.phone, zalo: me.zalo, status: me.status, lock_reason: me.lock_reason, created_at: me.created_at },
      reputation: reputation(c), counts: c, balances: bal,
      limits: { today, per_day: isNew ? s.daily_limit_new : s.daily_limit },
      referrals: refs.results.map((r) => ({
        ...r,
        status_label: REFERRAL_STATUSES[r.status as keyof typeof REFERRAL_STATUSES] || r.status,
        cancel_label: r.cancel_reason ? CANCEL_REASONS[String(r.cancel_reason)]?.label || '' : '',
      })),
      payouts: pays.results, kyc: kyc ?? null,
      kyc_allowed: !!kyc || bal.earning_count > 0,
      program: { min_payout_vnd: s.min_payout_vnd, pit_threshold_vnd: s.pit_threshold_vnd, pit_rate: s.pit_rate, payout_note: s.payout_note },
      options: { needed_when: NEEDED_WHEN, vehicle_hints: VEHICLE_HINTS },
      data_key_ready: !!env.CTV_DATA_KEY,
    });
  }

  if (path === '/api/ctv/referrals' && m === 'POST') {
    if (me.status !== 'ACTIVE') return json({ error: 'locked', message: 'Tài khoản đang bị khóa nên chưa gửi được đơn. Vui lòng liên hệ công ty.' }, 403);
    const body = await readJson(req);
    if (!body) return json({ error: 'bad_request' }, 400);
    const { ok, errors, value } = validateReferral(body);
    if (!ok) return json({ error: 'validation', errors }, 422);
    if (value.customer_phone === me.phone || (me.zalo && value.customer_phone === me.zalo))
      return json({ error: 'validation', errors: { customer_phone: 'Đây là số của chính bạn. Hãy gửi số của khách.' } }, 422);
    const [s, c, today] = await Promise.all([getSettings(env.DB), outcomeCounts(env.DB, me.id), dailyCount(env.DB, me.id)]);
    const limit = c.completed < s.new_until_completed ? s.daily_limit_new : s.daily_limit;
    if (today >= limit) return json({ error: 'daily_limit', message: `Bạn đã gửi ${today} đơn hôm nay, tối đa ${limit} đơn/ngày. Hạn mức tăng khi có đơn hoàn thành.` }, 429);
    if (await isDuplicate(env.DB, value.customer_phone, value.customer_tax_id, s.dup_days))
      return json({ error: 'duplicate', errors: { customer_phone: `Khách này đã có trong hệ thống (khách cũ của công ty, hoặc đã được giới thiệu / tự liên hệ trong ${s.dup_days} ngày gần đây), nên không nhận làm đơn giới thiệu.` } }, 409);
    const now = nowIso();
    for (let i = 0; i < 3; i++) {
      const ref = code('GT-');
      try {
        const row = await env.DB.prepare(
          `INSERT INTO ctv_referrals (ref, affiliate_id, customer_phone, customer_name, customer_tax_id, pickup, dropoff, cargo, vehicle_hint, needed_when, needed_date, intro_note, notes, is_test, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
        ).bind(ref, me.id, value.customer_phone, value.customer_name || null, value.customer_tax_id || null, value.pickup, value.dropoff, value.cargo,
          value.vehicle_hint, value.needed_when, value.needed_date, value.intro_note, value.notes || null, me.is_test || (env.ENVIRONMENT === 'production' ? 0 : 1), now, now)
          .first<{ id: number }>();
        await env.DB.prepare('INSERT INTO ctv_referral_history (referral_id, old_status, new_status, changed_by, created_at) VALUES (?, NULL, ?, ?, ?)')
          .bind(row!.id, 'RECEIVED', 'ctv:' + me.code, now).run();
        const when = NEEDED_WHEN[value.needed_when as keyof typeof NEEDED_WHEN] + (value.needed_date ? ` (${value.needed_date})` : '');
        const text = [
          '🤝 Đơn giới thiệu mới, gọi khách trong 5 phút',
          `Mã: ${ref}`,
          `Khách: ${value.customer_phone}${value.customer_name ? ` (${value.customer_name})` : ''}`,
          `Tuyến: ${value.pickup} → ${value.dropoff}`,
          `Hàng: ${value.cargo} · ${VEHICLE_HINTS[value.vehicle_hint as keyof typeof VEHICLE_HINTS]}`,
          `Cần xe: ${when}`,
          `Cách mở lời: ${value.intro_note}`,
          `Người giới thiệu: ${me.full_name} (${me.code}, ${me.phone})`,
          `Xem: ${origin}/admin/`,
        ].join('\n');
        ctx.waitUntil(notifyCtv(env, text, env.ENVIRONMENT !== 'production'));
        return json({ ok: true, ref }, 201);
      } catch (e) {
        const msg = String((e as Error)?.message || e);
        if (msg.includes('UNIQUE') && msg.includes('ref')) continue;
        console.error('ctv_referral_failed', msg.slice(0, 120));
        return unavailable();
      }
    }
    return unavailable();
  }

  if (path === '/api/ctv/payout-info' && m === 'PUT') {
    if (!env.CTV_DATA_KEY || env.CTV_DATA_KEY.length < 32) return unavailable();
    const bal = await balances(env.DB, me.id);
    const had = await env.DB.prepare('SELECT status FROM ctv_kyc WHERE affiliate_id = ?').bind(me.id).first<{ status: string }>();
    if (!had && bal.earning_count === 0) return json({ error: 'not_yet', message: 'Bạn chỉ cần nộp CCCD và tài khoản khi có khoản thưởng đầu tiên.' }, 409);
    const body = await readJson(req, 3_000_000);
    if (!body) return json({ error: 'bad_request', message: 'Dữ liệu quá lớn hoặc không hợp lệ. Hãy chụp lại ảnh nhỏ hơn.' }, 400);
    const { ok, errors, value } = validateKyc(body);
    const imgs: { side: 'front' | 'back'; mime: string; bytes: Uint8Array }[] = [];
    for (const side of ['front', 'back'] as const) {
      const v = body['cccd_' + side];
      const mm = typeof v === 'string' ? v.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/) : null;
      if (!mm) { if (!had || v) errors['cccd_' + side] = `Chụp ảnh mặt ${side === 'front' ? 'trước' : 'sau'} CCCD`; continue; }
      const bytes = Uint8Array.from(atob(mm[2]), (ch) => ch.charCodeAt(0));
      if (bytes.length > 1_200_000) { errors['cccd_' + side] = 'Ảnh quá lớn (tối đa 1,2 MB)'; continue; }
      imgs.push({ side, mime: mm[1], bytes });
    }
    if (!ok || Object.keys(errors).length) return json({ error: 'validation', errors }, 422);
    const key = env.CTV_DATA_KEY;
    const now = nowIso();
    const stmts: D1PreparedStatement[] = [
      env.DB.prepare(
        `INSERT INTO ctv_kyc (affiliate_id, full_name_on_id, cccd_enc, cccd_last4, bank_name, bank_account_enc, bank_last4, account_holder, status, consent_version, consent_at, submitted_at)
         VALUES (?,?,?,?,?,?,?,?,'SUBMITTED',?,?,?)
         ON CONFLICT(affiliate_id) DO UPDATE SET full_name_on_id = excluded.full_name_on_id, cccd_enc = excluded.cccd_enc, cccd_last4 = excluded.cccd_last4,
           bank_name = excluded.bank_name, bank_account_enc = excluded.bank_account_enc, bank_last4 = excluded.bank_last4, account_holder = excluded.account_holder,
           status = 'SUBMITTED', reject_note = NULL, verified_at = NULL, verified_by = NULL, consent_version = excluded.consent_version, consent_at = excluded.consent_at, submitted_at = excluded.submitted_at`,
      ).bind(me.id, value.full_name_on_id, await encryptText(key, value.cccd), value.cccd.slice(-4), value.bank_name, await encryptText(key, value.bank_account),
        value.bank_account.slice(-4), value.account_holder, CTV_CONSENT_VERSION, now, now),
    ];
    for (const im of imgs) {
      stmts.push(env.DB.prepare(
        `INSERT INTO ctv_kyc_files (affiliate_id, side, mime, data_enc, created_at) VALUES (?,?,?,?,?)
         ON CONFLICT(affiliate_id, side) DO UPDATE SET mime = excluded.mime, data_enc = excluded.data_enc, created_at = excluded.created_at`,
      ).bind(me.id, im.side, im.mime, await encryptBytes(key, im.bytes), now));
    }
    await env.DB.batch(stmts);
    await ctvAudit(env, 'ctv:' + me.code, 'kyc_submit', me.id, null);
    ctx.waitUntil(notifyCtv(env, `🪪 CTV ${me.code} (${me.full_name}) vừa nộp CCCD và tài khoản nhận thưởng. Vào quản trị để duyệt.`, env.ENVIRONMENT !== 'production'));
    return json({ ok: true });
  }

  if (path === '/api/ctv/password' && m === 'POST') {
    const body = await readJson(req);
    const oldPw = typeof body?.old_password === 'string' ? body.old_password : '';
    const newPw = typeof body?.new_password === 'string' ? body.new_password : '';
    if (newPw.length < 8 || newPw.length > 128) return json({ error: 'validation', errors: { new_password: 'Mật khẩu mới tối thiểu 8 ký tự' } }, 422);
    if (!(await rateLimit(env.DB, 'ctv_pw', String(me.id), salt, 5, 900))) return json({ error: 'rate_limited' }, 429);
    const row = await env.DB.prepare('SELECT password_hash FROM ctv_affiliates WHERE id = ?').bind(me.id).first<{ password_hash: string }>();
    if (!row || !(await pbkdf2Verify(oldPw, row.password_hash))) return json({ error: 'validation', errors: { old_password: 'Mật khẩu hiện tại chưa đúng' } }, 422);
    const a = await env.DB.prepare('UPDATE ctv_affiliates SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ? RETURNING id, session_version')
      .bind(await pbkdf2Hash(newPw, PW_ITER), nowIso(), me.id).first<{ id: number; session_version: number }>();
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(req, env, a!) });
  }

  // Nghỉ làm CTV: khóa tài khoản và xóa ngay CCCD, ảnh CCCD, số tài khoản.
  if (path === '/api/ctv/close' && m === 'POST') {
    const body = await readJson(req);
    if (body?.confirm !== 'NGHI') return json({ error: 'validation', errors: { confirm: 'Gõ NGHI để xác nhận' } }, 422);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM ctv_kyc_files WHERE affiliate_id = ?').bind(me.id),
      env.DB.prepare('DELETE FROM ctv_kyc WHERE affiliate_id = ?').bind(me.id),
      env.DB.prepare(`UPDATE ctv_affiliates SET status = 'CLOSED', session_version = session_version + 1, updated_at = ? WHERE id = ?`).bind(nowIso(), me.id),
    ]);
    await ctvAudit(env, 'ctv:' + me.code, 'close_and_delete_kyc', me.id, null);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
  }

  return json({ error: 'not_found' }, 404);
}

async function dailyCount(db: D1Database, affId: number): Promise<number> {
  const start = new Date(Date.parse(todayVN() + 'T00:00:00+07:00')).toISOString();
  const r = await db.prepare('SELECT COUNT(*) AS n FROM ctv_referrals WHERE affiliate_id = ? AND created_at >= ?').bind(affId, start).first<{ n: number }>();
  return r?.n ?? 0;
}

export { pitFor };
