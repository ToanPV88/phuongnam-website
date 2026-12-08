import type { Env } from './env';
import type { Session } from './auth';
import { checkCsrf } from './auth';
import { json, nowIso, readJson } from './http';
import { randomRef } from './crypto';
import { toCsv } from './csv';
import { toXlsx } from './xlsx';
import { handleProspectApi } from './prospect-api';
import { handleCtvAdminApi } from './ctv-admin';
import { handleMediaAdminApi } from './media';
import { validateQuote, SELF_SOURCES, CARGO_TYPES, LOAD_TYPES } from '../src/lib/quote-validation';

export const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'QUOTED', 'WON', 'LOST', 'SPAM'] as const;
export const STATUS_LABELS: Record<string, string> = { NEW: 'Mới', CONTACTED: 'Đã liên hệ', QUALIFIED: 'Có nhu cầu thật', QUOTED: 'Đã báo giá', WON: 'Chốt đơn', LOST: 'Không chốt', SPAM: 'Rác / spam' };
const ENTRY = ['web_form', 'hotline', 'zalo', 'referral', 'email', 'walk_in', 'other'] as const;
const CUSTOMER = ['new', 'returning', 'unknown'] as const;

function vnDayStartUtc(d: string) { return new Date(Date.parse(d + 'T00:00:00+07:00')).toISOString(); }
function buildFilters(u: URL) {
  const where: string[] = [];
  const args: unknown[] = [];
  const status = u.searchParams.get('status');
  if (status && (STATUSES as readonly string[]).includes(status)) { where.push('status = ?'); args.push(status); }
  const ch = u.searchParams.get('channel');
  if (ch && /^[a-z_]{2,30}$/.test(ch)) { where.push('acquisition_channel = ?'); args.push(ch); }
  const entry = u.searchParams.get('entry');
  if (entry && (ENTRY as readonly string[]).includes(entry)) { where.push('entry_channel = ?'); args.push(entry); }
  const src = u.searchParams.get('self_source');
  if (src && src in SELF_SOURCES) { where.push('self_reported_source = ?'); args.push(src); }
  const from = u.searchParams.get('from');
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) { where.push('created_at >= ?'); args.push(vnDayStartUtc(from)); }
  const to = u.searchParams.get('to');
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) { where.push('created_at < ?'); args.push(new Date(Date.parse(vnDayStartUtc(to)) + 86400_000).toISOString()); }
  const q = (u.searchParams.get('q') || '').trim().slice(0, 80);
  if (q) {
    const like = '%' + q.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
    const digits = q.replace(/\D/g, '');
    where.push(`(public_ref LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR contact_name LIKE ? ESCAPE '\\' OR pickup LIKE ? ESCAPE '\\' OR dropoff LIKE ? ESCAPE '\\'${digits.length >= 4 ? ' OR phone LIKE ?' : ''})`);
    args.push(like, like, like, like, like);
    if (digits.length >= 4) args.push('%' + digits.replace(/^0/, '') + '%');
  }
  if (u.searchParams.get('hide_test') === '1') where.push('is_test = 0');
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

async function audit(env: Env, leadId: number | null, actor: string, action: string, detail?: string) {
  await env.DB.prepare('INSERT INTO lead_audit_log (lead_id, actor, action, detail, created_at) VALUES (?,?,?,?,?)')
    .bind(leadId, actor, action, detail ?? null, nowIso()).run();
}

const LIST_COLS = 'id, public_ref, pickup, dropoff, cargo_type, load_type, phone, contact_name, company, status, entry_channel, acquisition_channel, self_reported_source, customer_type, utm_source, utm_campaign, is_test, created_at, updated_at';

export async function handleAdminApi(req: Request, env: Env, s: Session, path: string): Promise<Response> {
  const u = new URL(req.url);
  const m = req.method;
  if (m !== 'GET' && !checkCsrf(req, s)) return json({ error: 'csrf' }, 403);

  if (path === '/api/admin/me' && m === 'GET') return json({ user: s.user, role: s.role, csrf: s.csrf });

  if (path.startsWith('/api/admin/prospects') || path.startsWith('/api/admin/watch/') || path.startsWith('/api/admin/tenders')) {
    const r = await handleProspectApi(req, env, s, path);
    if (r) return r;
  }

  if (path === '/api/admin/media' || path.startsWith('/api/admin/media/')) {
    const r = await handleMediaAdminApi(req, env, s, path);
    return r ?? json({ error: 'not_found' }, 404);
  }

  if (path.startsWith('/api/admin/ctv/')) {
    const r = await handleCtvAdminApi(req, env, s, path);
    return r ?? json({ error: 'not_found' }, 404);
  }

  if (path === '/api/admin/leads' && m === 'GET') {
    const { sql, args } = buildFilters(u);
    const size = Math.min(100, Math.max(1, Number(u.searchParams.get('page_size')) || 25));
    const page = Math.max(1, Number(u.searchParams.get('page')) || 1);
    const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quote_requests ${sql}`).bind(...args).first<{ n: number }>();
    const rows = await env.DB.prepare(`SELECT ${LIST_COLS} FROM quote_requests ${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(...args, size, (page - 1) * size).all();
    return json({ total: total?.n ?? 0, page, page_size: size, items: rows.results });
  }

  if (path === '/api/admin/leads' && m === 'POST') {
    const body = await readJson(req);
    if (!body) return json({ error: 'bad_request' }, 400);
    const { ok, errors, value } = validateQuote(body);
    const entry = String(body.entry_channel || '');
    if (!(ENTRY as readonly string[]).includes(entry) || entry === 'web_form') errors.entry_channel = 'Chọn kênh tiếp nhận';
    const ctype = (CUSTOMER as readonly string[]).includes(String(body.customer_type)) ? String(body.customer_type) : 'unknown';
    const referredBy = typeof body.referred_by === 'string' ? body.referred_by.trim().slice(0, 120) : '';
    if (!ok || errors.entry_channel) return json({ error: 'validation', errors }, 422);
    const now = nowIso();
    const ref = randomRef();
    const row = await env.DB.prepare(
      `INSERT INTO quote_requests (public_ref, pickup, dropoff, cargo_type, weight_kg, pieces, dimensions, load_type, pickup_date, phone,
        contact_name, company, vat, loading_help, multi_drop, notes, status, entry_channel, acquisition_channel, self_reported_source,
        referred_by, customer_type, is_test, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'NEW',?,?,?,?,?,?,?,?,?) RETURNING id`,
    ).bind(ref, value.pickup, value.dropoff, value.cargo_type, value.weight_kg, value.pieces, value.dimensions || null, value.load_type,
      value.pickup_date, value.phone, value.contact_name || null, value.company || null, value.vat, value.loading_help, value.multi_drop,
      value.notes || null, entry, entry === 'referral' ? 'referral_offline' : 'offline_' + entry, value.self_reported_source,
      referredBy || null, ctype, env.ENVIRONMENT === 'production' ? 0 : 1, s.user, now, now).first<{ id: number }>();
    await env.DB.prepare('INSERT INTO lead_status_history (lead_id, old_status, new_status, changed_by, created_at) VALUES (?, NULL, ?, ?, ?)')
      .bind(row!.id, 'NEW', s.user, now).run();
    await audit(env, row!.id, s.user, 'create_manual', entry);
    return json({ id: row!.id, ref }, 201);
  }

  if (path === '/api/admin/leads/export.xlsx' && m === 'GET') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const { sql, args } = buildFilters(u);
    const rows = await env.DB.prepare(`SELECT q.*, (SELECT body FROM lead_notes n WHERE n.lead_id = q.id ORDER BY n.id DESC LIMIT 1) AS last_note FROM quote_requests q ${sql} ORDER BY created_at DESC LIMIT 5000`)
      .bind(...args).all<Record<string, unknown>>();
    const vnTime = (iso: unknown) => typeof iso === 'string' ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : '';
    const yn = (v: unknown) => v === 1 ? 'Có' : v === 0 ? 'Không' : '';
    const data = rows.results.map((r) => ({
      ...r, created_vn: vnTime(r.created_at), status_vn: STATUS_LABELS[String(r.status)] || r.status,
      cargo_vn: (CARGO_TYPES as Record<string, string>)[String(r.cargo_type)] || r.cargo_type,
      load_vn: (LOAD_TYPES as Record<string, string>)[String(r.load_type)] || r.load_type,
      vat_vn: yn(r.vat), test_vn: r.is_test ? 'Test' : '',
    }));
    const cols = [
      { key: 'public_ref', label: 'Mã', width: 14 }, { key: 'created_vn', label: 'Thời gian (giờ VN)', width: 18 }, { key: 'status_vn', label: 'Trạng thái', width: 14 },
      { key: 'contact_name', label: 'Người liên hệ' }, { key: 'phone', label: 'Số điện thoại', width: 15 }, { key: 'company', label: 'Công ty' },
      { key: 'pickup', label: 'Điểm lấy', width: 28 }, { key: 'dropoff', label: 'Điểm giao', width: 28 }, { key: 'cargo_vn', label: 'Loại hàng', width: 22 },
      { key: 'load_vn', label: 'Hình thức' }, { key: 'weight_kg', label: 'Khối lượng (kg)', width: 12 }, { key: 'pieces', label: 'Số kiện', width: 10 },
      { key: 'dimensions', label: 'Kích thước' }, { key: 'pickup_date', label: 'Ngày lấy', width: 12 }, { key: 'vat_vn', label: 'Cần VAT', width: 10 },
      { key: 'notes', label: 'Ghi chú của khách', width: 30 }, { key: 'last_note', label: 'Ghi chú nội bộ mới nhất', width: 30 },
      { key: 'acquisition_channel', label: 'Nguồn', width: 16 }, { key: 'self_reported_source', label: 'Khách tự khai' }, { key: 'utm_campaign', label: 'Chiến dịch' },
      { key: 'entry_channel', label: 'Kênh tiếp nhận' }, { key: 'test_vn', label: 'Dữ liệu test', width: 10 },
    ];
    await audit(env, null, s.user, 'export_xlsx', `${data.length} rows`);
    return new Response(toXlsx(cols, data, 'Khach hoi gia'), {
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="khach-hoi-gia-${new Date().toISOString().slice(0, 10)}.xlsx"`, 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/api/admin/leads/export' && m === 'GET') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const { sql, args } = buildFilters(u);
    const rows = await env.DB.prepare(`SELECT public_ref, created_at, status, pickup, dropoff, cargo_type, weight_kg, pieces, dimensions, load_type, pickup_date, phone, contact_name, company, vat, loading_help, multi_drop, notes, entry_channel, acquisition_channel, utm_source, utm_medium, utm_campaign, landing_path, self_reported_source, referred_by, customer_type, is_test FROM quote_requests ${sql} ORDER BY created_at DESC LIMIT 5000`)
      .bind(...args).all<Record<string, unknown>>();
    const headers = rows.results.length ? Object.keys(rows.results[0]) : ['public_ref'];
    await audit(env, null, s.user, 'export_csv', `${rows.results.length} rows`);
    return new Response(toCsv(headers, rows.results), {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' },
    });
  }

  if (path === '/api/admin/stats' && m === 'GET') {
    const { sql, args } = buildFilters(u);
    const q = (col: string) => env.DB.prepare(
      `SELECT COALESCE(${col}, '(trống)') AS k, COUNT(*) AS total, SUM(status IN ('QUALIFIED','QUOTED','WON')) AS qualified, SUM(status = 'WON') AS won, SUM(status = 'SPAM') AS spam FROM quote_requests ${sql} GROUP BY k ORDER BY total DESC`,
    ).bind(...args).all();
    const [byChannel, byEntry, bySelf, byStatus, byCampaign] = await Promise.all([
      q('acquisition_channel'), q('entry_channel'), q('self_reported_source'), q('status'), q("utm_source || ' / ' || COALESCE(utm_campaign,'-')"),
    ]);
    // Lượt bấm Gọi/Zalo (bảng cta_clicks, đếm theo ngày giờ VN)
    const cw: string[] = []; const ca: unknown[] = [];
    const f = u.searchParams.get('from'); const t = u.searchParams.get('to');
    if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) { cw.push('day >= ?'); ca.push(f); }
    if (t && /^\d{4}-\d{2}-\d{2}$/.test(t)) { cw.push('day <= ?'); ca.push(t); }
    const cwhere = cw.length ? 'WHERE ' + cw.join(' AND ') : '';
    const [clickByEvent, clickByLoc, clickByDay] = await Promise.all([
      env.DB.prepare(`SELECT event AS k, SUM(count) AS total FROM cta_clicks ${cwhere} GROUP BY event ORDER BY total DESC`).bind(...ca).all(),
      env.DB.prepare(`SELECT event || ' · ' || cta_location AS k, SUM(count) AS total FROM cta_clicks ${cwhere} GROUP BY event, cta_location ORDER BY total DESC LIMIT 30`).bind(...ca).all(),
      env.DB.prepare(`SELECT day AS k, SUM(CASE WHEN event='click_call' THEN count ELSE 0 END) AS calls, SUM(CASE WHEN event='click_zalo' THEN count ELSE 0 END) AS zalo FROM cta_clicks ${cwhere} GROUP BY day ORDER BY day DESC LIMIT 31`).bind(...ca).all(),
    ]);
    return json({ byChannel: byChannel.results, byEntry: byEntry.results, bySelf: bySelf.results, byStatus: byStatus.results, byCampaign: byCampaign.results,
      clicks: { byEvent: clickByEvent.results, byLocation: clickByLoc.results, byDay: clickByDay.results } });
  }

  const idm = path.match(/^\/api\/admin\/leads\/(\d{1,10})$/);
  if (idm) {
    const id = Number(idm[1]);
    const lead = await env.DB.prepare('SELECT * FROM quote_requests WHERE id = ?').bind(id).first<Record<string, unknown>>();
    if (!lead) return json({ error: 'not_found' }, 404);
    delete lead.idempotency_key; delete lead.payload_hash;
    if (m === 'GET') {
      const [h, n, na] = await Promise.all([
        env.DB.prepare('SELECT old_status, new_status, changed_by, created_at FROM lead_status_history WHERE lead_id = ? ORDER BY id').bind(id).all(),
        env.DB.prepare('SELECT author, body, created_at FROM lead_notes WHERE lead_id = ? ORDER BY id').bind(id).all(),
        env.DB.prepare('SELECT channel, status, attempted_at, error_code FROM notification_attempts WHERE lead_id = ? ORDER BY id').bind(id).all(),
      ]);
      return json({ lead, history: h.results, notes: n.results, notifications: na.results });
    }
    if (m === 'PATCH') {
      const body = await readJson(req);
      if (!body) return json({ error: 'bad_request' }, 400);
      const now = nowIso();
      const sets: string[] = [];
      const args: unknown[] = [];
      const stmts: D1PreparedStatement[] = [];
      if (body.status !== undefined) {
        if (!(STATUSES as readonly string[]).includes(String(body.status))) return json({ error: 'validation', errors: { status: 'Trạng thái không hợp lệ' } }, 422);
        if (body.status !== lead.status) {
          sets.push('status = ?'); args.push(body.status);
          stmts.push(env.DB.prepare('INSERT INTO lead_status_history (lead_id, old_status, new_status, changed_by, created_at) VALUES (?,?,?,?,?)').bind(id, lead.status, body.status, s.user, now));
        }
      }
      if (body.customer_type !== undefined) {
        if (!(CUSTOMER as readonly string[]).includes(String(body.customer_type))) return json({ error: 'validation', errors: { customer_type: 'Không hợp lệ' } }, 422);
        sets.push('customer_type = ?'); args.push(body.customer_type);
      }
      if (body.self_reported_source !== undefined) {
        const v = body.self_reported_source === '' ? null : String(body.self_reported_source);
        if (v !== null && !(v in SELF_SOURCES)) return json({ error: 'validation', errors: { self_reported_source: 'Không hợp lệ' } }, 422);
        sets.push('self_reported_source = ?'); args.push(v);
      }
      if (body.referred_by !== undefined) { sets.push('referred_by = ?'); args.push(String(body.referred_by).trim().slice(0, 120) || null); }
      if (typeof body.note === 'string' && body.note.trim()) {
        stmts.push(env.DB.prepare('INSERT INTO lead_notes (lead_id, author, body, created_at) VALUES (?,?,?,?)').bind(id, s.user, body.note.trim().slice(0, 2000), now));
      }
      if (!sets.length && !stmts.length) return json({ error: 'validation', errors: { _: 'Không có thay đổi' } }, 422);
      if (sets.length) stmts.unshift(env.DB.prepare(`UPDATE quote_requests SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...args, now, id));
      stmts.push(env.DB.prepare('INSERT INTO lead_audit_log (lead_id, actor, action, detail, created_at) VALUES (?,?,?,?,?)').bind(id, s.user, 'update', Object.keys(body).join(','), now));
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM quote_requests WHERE id = ?').bind(id),
        env.DB.prepare('INSERT INTO lead_audit_log (lead_id, actor, action, detail, created_at) VALUES (NULL,?,?,?,?)').bind(s.user, 'delete', String(lead.public_ref), nowIso()),
      ]);
      return json({ ok: true });
    }
  }
  return json({ error: 'not_found' }, 404);
}
