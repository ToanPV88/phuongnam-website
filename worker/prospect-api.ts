// API quản trị cho "Khách tiềm năng" và "Tin cần xe". Chỉ chạy sau khi đăng nhập (xem index.ts).
import type { Env } from './env';
import type { Session } from './auth';
import { json, nowIso, readJson } from './http';
import { runPostScan } from './watch';
import { runTenderScan } from './tenders';
import { cleanPhone, industryOf, INDUSTRIES, norm, PROVINCE_NAMES, provinceByName, scorePost, scoreProspect } from '../src/lib/prospecting';
import { postDrafts, prospectDrafts } from '../src/lib/outreach';

export const PROSPECT_STATUSES: Record<string, string> = { NEW: 'Mới', CONTACTED: 'Đã liên hệ', INTERESTED: 'Quan tâm', NOT_FIT: 'Không phù hợp', DO_NOT_CONTACT: 'Không liên hệ nữa' };
export const TENDER_STATUSES: Record<string, string> = { NEW: 'Mới', FOLLOW: 'Đang theo', IGNORED: 'Bỏ qua' };
export const POST_STATUSES: Record<string, string> = { NEW: 'Mới', REPLIED: 'Đã trả lời', IGNORED: 'Bỏ qua' };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
async function audit(env: Env, actor: string, action: string, detail: string) {
  await env.DB.prepare('INSERT INTO lead_audit_log (lead_id, actor, action, detail, created_at) VALUES (NULL,?,?,?,?)').bind(actor, action, detail.slice(0, 200), nowIso()).run();
}
async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** CSV đơn giản (dấu phẩy hoặc chấm phẩy, có ngoặc kép). */
export function parseCsv(text: string): string[][] {
  const first = text.split('\n')[0] || '';
  const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const HEAD: Record<string, string> = {
  ten: 'name', 'ten cong ty': 'name', 'ten doanh nghiep': 'name', name: 'name', company: 'name', 'cong ty': 'name',
  sdt: 'phone', 'so dien thoai': 'phone', 'dien thoai': 'phone', phone: 'phone', website: 'website', web: 'website', email: 'email',
  nganh: 'industry', 'nganh nghe': 'industry', industry: 'industry', tinh: 'province', 'tinh thanh': 'province', province: 'province',
  'dia chi': 'address', address: 'address',
  'ngay thanh lap': 'start_date', 'nam thanh lap': 'start_date', 'ngay mo': 'start_date', 'start date': 'start_date',
};

export async function handleProspectApi(req: Request, env: Env, s: Session, path: string): Promise<Response | null> {
  const u = new URL(req.url);
  const m = req.method;

  // ----- Khách tiềm năng -----
  if (path === '/api/admin/prospects' && m === 'GET') {
    const where: string[] = []; const args: unknown[] = [];
    const st = u.searchParams.get('status');
    if (st && st in PROSPECT_STATUSES) { where.push('status = ?'); args.push(st); } else where.push("status NOT IN ('DO_NOT_CONTACT','NOT_FIT')");
    const min = Number(u.searchParams.get('min_score'));
    if (min > 0) { where.push('score >= ?'); args.push(min); }
    const pv = u.searchParams.get('province');
    if (pv && pv in PROVINCE_NAMES) { where.push('province = ?'); args.push(pv); }
    const ind = u.searchParams.get('industry');
    if (ind && ind in INDUSTRIES) { where.push('industry = ?'); args.push(ind); }
    if (u.searchParams.get('new_week') === '1') { where.push('first_seen >= ?'); args.push(new Date(Date.now() - 7 * 86400_000).toISOString()); }
    const q = str(u.searchParams.get('q'), 80);
    if (q) { const like = '%' + q.replace(/[\\%_]/g, (x) => '\\' + x) + '%'; where.push("(name LIKE ? ESCAPE '\\' OR address LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')"); args.push(like, like, like); }
    const sql = 'WHERE ' + where.join(' AND ');
    const size = 50; const page = Math.max(1, Number(u.searchParams.get('page')) || 1);
    const [total, rows, last] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS n FROM prospects ${sql}`).bind(...args).first<{ n: number }>(),
      env.DB.prepare(`SELECT id, source, name, industry, province, address, phone, website, email, score, status, first_seen FROM prospects ${sql} ORDER BY score DESC, id DESC LIMIT ? OFFSET ?`).bind(...args, size, (page - 1) * size).all(),
      env.DB.prepare("SELECT started_at, finished_at, found, error FROM scan_runs WHERE kind = 'prospects' ORDER BY id DESC LIMIT 1").first(),
    ]);
    return json({ total: total?.n ?? 0, page, page_size: size, items: rows.results, last_run: last, industries: Object.fromEntries(Object.entries(INDUSTRIES).map(([k, v]) => [k, v.label])), provinces: PROVINCE_NAMES, statuses: PROSPECT_STATUSES });
  }

  if (path === '/api/admin/prospects/import' && m === 'POST') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const body = await readJson(req);
    const csv = str(body?.csv, 500_000);
    const rows = parseCsv(csv);
    if (rows.length < 2) return json({ error: 'validation', errors: { csv: 'Cần dòng tiêu đề và ít nhất 1 dòng dữ liệu' } }, 422);
    const cols = rows[0].map((h) => HEAD[norm(h).trim()] || '');
    if (!cols.includes('name')) return json({ error: 'validation', errors: { csv: 'Thiếu cột "Tên công ty"' } }, 422);
    const now = nowIso(); const stmts: D1PreparedStatement[] = []; let skipped = 0;
    for (const r of rows.slice(1, 2001)) {
      const o: Record<string, string> = {};
      cols.forEach((c, i) => { if (c) o[c] = (r[i] || '').trim(); });
      const name = o.name?.slice(0, 200);
      if (!name) { skipped++; continue; }
      let industry: string | null = Object.entries(INDUSTRIES).find(([k, v]) => k === o.industry || norm(v.label) === norm(o.industry || ''))?.[0] ?? industryOf(name + ' ' + (o.industry || ''));
      if (!industry) { skipped++; continue; } // công ty vận tải
      const phone = cleanPhone(o.phone); const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email || '') ? o.email.slice(0, 120) : null;
      const website = o.website ? o.website.slice(0, 200) : null;
      const province = provinceByName(o.province) || provinceByName(o.address);
      const sc = scoreProspect({ name, industry, province, phone, website, email, startDate: o.start_date || null });
      const ref = 'import:' + await sha(norm(name) + '|' + (phone || ''));
      stmts.push(env.DB.prepare(`INSERT INTO prospects (source, source_ref, name, industry, province, address, phone, website, email, score, score_reasons, first_seen, last_seen, updated_at)
        VALUES ('import',?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source, source_ref) DO UPDATE SET last_seen = excluded.last_seen,
        phone = CASE WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL ELSE excluded.phone END,
        email = CASE WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL ELSE excluded.email END`)
        .bind(ref, name, industry, province, o.address?.slice(0, 300) || null, phone, website, email, sc.score, sc.reasons.join('; '), now, now, now));
    }
    for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
    await audit(env, s.user, 'prospects_import', `${stmts.length} rows`);
    return json({ imported: stmts.length, skipped });
  }

  const pm = path.match(/^\/api\/admin\/prospects\/(\d{1,10})$/);
  if (pm) {
    const id = Number(pm[1]);
    const p = await env.DB.prepare('SELECT * FROM prospects WHERE id = ?').bind(id).first<Record<string, unknown>>();
    if (!p) return json({ error: 'not_found' }, 404);
    if (m === 'GET') return json({ prospect: p, drafts: p.status === 'DO_NOT_CONTACT' ? [] : prospectDrafts({ name: String(p.name), industry: String(p.industry) }) });
    if (m === 'PATCH') {
      const body = await readJson(req);
      if (!body) return json({ error: 'bad_request' }, 400);
      const now = nowIso(); const sets: string[] = ['updated_at = ?']; const args: unknown[] = [now];
      if (body.status !== undefined) {
        if (!(String(body.status) in PROSPECT_STATUSES)) return json({ error: 'validation' }, 422);
        sets.push('status = ?'); args.push(body.status);
        if (body.status === 'CONTACTED' && !p.contacted_at) { sets.push('contacted_at = ?'); args.push(now); }
        // Theo yêu cầu không liên hệ: xóa SĐT/email, chỉ giữ tên để lần quét sau không thêm lại.
        if (body.status === 'DO_NOT_CONTACT') sets.push('phone = NULL', 'email = NULL');
      }
      if (body.note !== undefined) { sets.push('note = ?'); args.push(str(body.note, 2000) || null); }
      await env.DB.prepare(`UPDATE prospects SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
      await audit(env, s.user, 'prospect_update', `${id} ${body.status ?? ''}`);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
      // Xóa hẳn dữ liệu liên hệ nhưng giữ dấu để không bị nhập lại tự động.
      await env.DB.prepare("UPDATE prospects SET status = 'DO_NOT_CONTACT', phone = NULL, email = NULL, address = NULL, note = NULL, updated_at = ? WHERE id = ?").bind(nowIso(), id).run();
      await audit(env, s.user, 'prospect_delete', String(id));
      return json({ ok: true });
    }
  }

  // ----- Tin cần xe -----
  if (path === '/api/admin/watch/posts' && m === 'GET') {
    const st = u.searchParams.get('status') || 'NEW';
    const where = st in POST_STATUSES ? 'WHERE p.status = ?' : '';
    const [rows, sources, runs] = await Promise.all([
      env.DB.prepare(`SELECT p.id, p.url, p.title, p.snippet, p.published_at, p.found_at, p.score, p.route, p.reasons, p.status, p.lead_type, p.flags, COALESCE(s.name, CASE WHEN p.source_key IS NOT NULL THEN 'crawler: ' || p.source_key END) AS source FROM watch_posts p LEFT JOIN watch_sources s ON s.id = p.source_id ${where} ORDER BY p.found_at DESC, p.score DESC LIMIT 100`).bind(...(where ? [st] : [])).all(),
      env.DB.prepare('SELECT id, name, url, enabled, last_checked_at, last_status FROM watch_sources ORDER BY id').all(),
      env.DB.prepare("SELECT started_at, finished_at, checked, found, alerted, CASE WHEN kind = 'crawler' THEN 'crawler ' || source_key || ' · ' || COALESCE(status, '') || COALESCE(' · ' || error, '') ELSE error END AS error FROM scan_runs WHERE kind IN ('posts', 'crawler') ORDER BY id DESC LIMIT 15").all(),
    ]);
    return json({ items: rows.results, sources: sources.results, runs: runs.results, statuses: POST_STATUSES });
  }

  if (path === '/api/admin/watch/rejects' && m === 'GET') {
    const [rows, sum] = await Promise.all([
      env.DB.prepare('SELECT r.id, r.url, r.title, r.snippet, r.found_at, r.score, r.reason, s.name AS source FROM watch_rejects r LEFT JOIN watch_sources s ON s.id = r.source_id ORDER BY r.found_at DESC, r.id DESC LIMIT 100').all(),
      env.DB.prepare('SELECT reason, COUNT(*) AS n FROM watch_rejects GROUP BY reason ORDER BY n DESC').all(),
    ]);
    return json({ items: rows.results, summary: sum.results });
  }
  const rk = path.match(/^\/api\/admin\/watch\/rejects\/(\d{1,10})\/keep$/);
  if (rk && m === 'POST') {
    const r = await env.DB.prepare('SELECT * FROM watch_rejects WHERE id = ?').bind(Number(rk[1])).first<Record<string, unknown>>();
    if (!r) return json({ error: 'not_found' }, 404);
    const row = await env.DB.prepare("INSERT INTO watch_posts (source_id, url, url_hash, title, snippet, published_at, found_at, score, route, reasons) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(url_hash) DO UPDATE SET status = 'NEW' RETURNING id")
      .bind(r.source_id, r.url, r.url_hash, r.title, r.snippet, r.published_at, nowIso(), r.score, r.route, 'Bạn chọn từ tin bị loại').first<{ id: number }>();
    await env.DB.prepare('DELETE FROM watch_rejects WHERE id = ?').bind(r.id).run();
    return json({ id: row?.id ?? null });
  }

  if (path === '/api/admin/watch/analyze' && m === 'POST') {
    const body = await readJson(req);
    const text = str(body?.text, 3000);
    if (text.length < 10) return json({ error: 'validation', errors: { text: 'Dán nội dung tin (ít nhất 10 ký tự)' } }, 422);
    let url = str(body?.url, 500);
    if (url && !/^https?:\/\//.test(url)) url = '';
    const sc = scorePost(text);
    let id: number | null = null;
    if (body?.save) {
      const now = nowIso();
      const row = await env.DB.prepare('INSERT INTO watch_posts (source_id, url, url_hash, title, snippet, found_at, score, route, reasons) VALUES (NULL,?,?,?,?,?,?,?,?) ON CONFLICT(url_hash) DO UPDATE SET found_at = excluded.found_at RETURNING id')
        .bind(url || null, await sha(url || text), text.slice(0, 120), text.slice(0, 600), now, sc.score, sc.route, sc.reasons.join('; ')).first<{ id: number }>();
      id = row?.id ?? null;
    }
    return json({ id, score: sc.score, need: sc.need, offer: sc.offer, route: sc.route, reasons: sc.reasons, drafts: postDrafts({ route: sc.route }) });
  }

  const wm = path.match(/^\/api\/admin\/watch\/posts\/(\d{1,10})$/);
  if (wm) {
    const id = Number(wm[1]);
    const p = await env.DB.prepare('SELECT * FROM watch_posts WHERE id = ?').bind(id).first<Record<string, unknown>>();
    if (!p) return json({ error: 'not_found' }, 404);
    if (m === 'GET') return json({ post: p, drafts: postDrafts({ route: p.route as string | null }) });
    if (m === 'PATCH') {
      const body = await readJson(req);
      if (!body || !(String(body.status) in POST_STATUSES)) return json({ error: 'validation' }, 422);
      await env.DB.prepare('UPDATE watch_posts SET status = ? WHERE id = ?').bind(body.status, id).run();
      return json({ ok: true });
    }
  }

  if (path === '/api/admin/watch/sources' && m === 'POST') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const body = await readJson(req);
    const url = str(body?.url, 1000); const name = str(body?.name, 100) || 'Nguồn RSS';
    let ok = false; try { ok = new URL(url).protocol === 'https:'; } catch { /* */ }
    if (!ok) return json({ error: 'validation', errors: { url: 'Cần link RSS bắt đầu bằng https://' } }, 422);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM watch_sources').first<{ n: number }>();
    if ((n?.n ?? 0) >= 20) return json({ error: 'validation', errors: { url: 'Tối đa 20 nguồn (giới hạn gói miễn phí)' } }, 422);
    await env.DB.prepare('INSERT INTO watch_sources (name, url, created_at) VALUES (?,?,?) ON CONFLICT(url) DO UPDATE SET name = excluded.name, enabled = 1').bind(name, url, nowIso()).run();
    await audit(env, s.user, 'watch_source_add', name);
    return json({ ok: true }, 201);
  }
  const sm = path.match(/^\/api\/admin\/watch\/sources\/(\d{1,10})$/);
  if (sm && (m === 'PATCH' || m === 'DELETE')) {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const id = Number(sm[1]);
    if (m === 'DELETE') await env.DB.prepare('DELETE FROM watch_sources WHERE id = ?').bind(id).run();
    else { const body = await readJson(req); await env.DB.prepare('UPDATE watch_sources SET enabled = ? WHERE id = ?').bind(body?.enabled ? 1 : 0, id).run(); }
    return json({ ok: true });
  }

  if (path === '/api/admin/watch/scan' && m === 'POST') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    const r = await runPostScan(env, u.origin);
    return json(r);
  }

  // ----- Gói thầu (Báo Đấu thầu) -----
  if (path === '/api/admin/tenders' && m === 'GET') {
    const all = u.searchParams.get('all') === '1';
    const st = u.searchParams.get('status');
    const where: string[] = []; const args: unknown[] = [];
    if (!all) where.push('matched = 1');
    if (st && st in TENDER_STATUSES) { where.push('status = ?'); args.push(st); }
    const [rows, runs, next] = await Promise.all([
      env.DB.prepare(`SELECT id, url, title, published_at, deadline, matched, keywords, snippet, found_at, status FROM tenders ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY found_at DESC, id DESC LIMIT 100`).bind(...args).all(),
      env.DB.prepare("SELECT started_at, finished_at, checked, found, error FROM scan_runs WHERE kind = 'tenders' ORDER BY id DESC LIMIT 10").all(),
      env.DB.prepare("SELECT value FROM scan_state WHERE key = 'tenders_next_at'").first<{ value: string }>(),
    ]);
    return json({ items: rows.results, runs: runs.results, next_at: next?.value ?? null, statuses: TENDER_STATUSES });
  }
  const tm = path.match(/^\/api\/admin\/tenders\/(\d{1,10})$/);
  if (tm && m === 'PATCH') {
    const body = await readJson(req);
    if (!body || !(String(body.status) in TENDER_STATUSES)) return json({ error: 'validation' }, 422);
    await env.DB.prepare('UPDATE tenders SET status = ? WHERE id = ?').bind(body.status, Number(tm[1])).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/tenders/scan' && m === 'POST') {
    if (s.role !== 'admin') return json({ error: 'forbidden' }, 403);
    return json(await runTenderScan(env, u.origin));
  }

  return null;
}
