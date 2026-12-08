// API nội bộ nhận dữ liệu từ crawler (repo công khai freight-data-crawler, chạy trên GitHub Actions).
// Hợp đồng công khai: docs/api-contract.md + docs/openapi.yaml bên repo crawler. Ghi chú nội bộ: docs/CRAWLER.md.
// Nguyên tắc: crawler KHÔNG chạm D1; Worker là nơi duy nhất ghi D1, chống trùng và quyết định báo Telegram.
// Không ghi nội dung tin / số điện thoại ra log. Lỗi trả về chỉ có mã, không lộ dữ liệu.
import type { Env } from './env';
import { json, nowIso } from './http';
import { sha256Hex, timingSafeEqual } from './crypto';
import { rateLimit } from './ratelimit';
import { canonicalUrl } from './watch';
import { norm, scorePost } from '../src/lib/prospecting';

export const API_VERSION = '1.0';
const PREFIX = '/api/internal/crawler/v1';
export const MAX_BATCH = 100;
const MAX_BODY = 1_000_000;
const RATE_PER_MIN = 120;
const LEAD_TYPES = ['CARGO_REQUEST', 'VEHICLE_AVAILABLE', 'TRANSPORT_TENDER', 'ADVERTISEMENT', 'IRRELEVANT', 'UNKNOWN'] as const;
const FLAGS = ['FULL_TRUCK_LOAD', 'PARTIAL_LOAD', 'RETURN_TRIP', 'URGENT', 'SUSPICIOUS'] as const;
const RUN_STATUSES = ['running', 'success', 'partial', 'failed', 'blocked'] as const;
const SOURCE_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const TELEGRAM_MAX_ATTEMPTS = 3;

type Item = Record<string, unknown>;
interface ItemResult { index: number; external_id: string | null; status: string; id?: number; code?: string; field?: string; retryable?: boolean }

const err = (status: number, code: string, extra: Record<string, unknown> = {}) => json({ error: code, ...extra }, status);

// ---------- Xác thực ----------
async function authorized(req: Request, env: Env): Promise<boolean> {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer\s+(\S{24,200})$/);
  if (!m) return false;
  const got = await sha256Hex(m[1]);
  // CRAWLER_API_KEY có thể chứa 2 khóa cách nhau dấu phẩy để xoay khóa không gián đoạn
  for (const k of (env.CRAWLER_API_KEY || '').split(',').map((x) => x.trim()).filter((x) => x.length >= 24)) {
    if (timingSafeEqual(got, await sha256Hex(k))) return true;
  }
  return false;
}

// ---------- Kiểm tra dữ liệu ----------
const str = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};
const num = (v: unknown, min: number, max: number): number | null | undefined => {
  if (v === undefined || v === null) return null;
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
};
const isoTime = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) || !/(Z|[+-]\d{2}:?\d{2})$/.test(v)) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};
const httpUrl = (v: unknown): string | null | undefined => {
  const s = str(v, 1000);
  if (s === null || s === undefined) return s;
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined; } catch { return undefined; }
};

const TEXT_FIELDS: [string, number][] = [
  ['title', 300], ['content', 5000], ['source_name', 120], ['source_type', 40], ['group_name', 200],
  ['origin_province', 80], ['origin_district', 80], ['origin_address', 300],
  ['destination_province', 80], ['destination_district', 80], ['destination_address', 300],
  ['cargo_type', 120], ['vehicle_type', 80], ['transport_date', 40], ['pickup_time', 40], ['currency', 8], ['urgency', 20],
  ['contact_name', 120], ['contact_phone', 40], ['contact_channel', 40], ['status', 20],
];
const NUM_FIELDS: [string, number, number][] = [
  ['cargo_weight_kg', 0, 1_000_000], ['cargo_volume_m3', 0, 10_000], ['vehicle_capacity_tons', 0, 200],
  ['vehicle_quantity', 0, 1000], ['expected_price', 0, 1e12], ['distance_km', 0, 5000], ['confidence_score', 0, 1],
];
const TIME_FIELDS = ['posted_at', 'crawled_at', 'first_seen_at', 'last_seen_at', 'updated_at', 'expires_at'];
const URL_FIELDS = ['source_url', 'group_url', 'contact_url'];

export function validateItem(raw: unknown): { ok: true; item: Item } | { ok: false; code: string; field?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, code: 'invalid_item' };
  const r = raw as Item;
  const out: Item = {};
  const ext = str(r.external_id, 200);
  if (!ext) return { ok: false, code: 'missing_external_id', field: 'external_id' };
  out.external_id = ext;
  for (const [k, max] of TEXT_FIELDS) { const v = str(r[k], max); if (v === undefined) return { ok: false, code: 'invalid_field', field: k }; out[k] = v; }
  for (const [k, a, b] of NUM_FIELDS) { const v = num(r[k], a, b); if (v === undefined) return { ok: false, code: 'invalid_field', field: k }; out[k] = v; }
  for (const k of TIME_FIELDS) { const v = isoTime(r[k]); if (v === undefined) return { ok: false, code: 'invalid_field', field: k }; out[k] = v; }
  for (const k of URL_FIELDS) { const v = httpUrl(r[k]); if (v === undefined) return { ok: false, code: 'invalid_field', field: k }; out[k] = v; }
  const lt = r.lead_type ?? 'UNKNOWN';
  if (!(LEAD_TYPES as readonly unknown[]).includes(lt)) return { ok: false, code: 'invalid_field', field: 'lead_type' };
  out.lead_type = lt;
  const flags = r.flags ?? [];
  if (!Array.isArray(flags) || flags.length > FLAGS.length || flags.some((f) => !(FLAGS as readonly unknown[]).includes(f))) return { ok: false, code: 'invalid_field', field: 'flags' };
  out.flags = [...new Set(flags as string[])];
  if (!out.title && !out.content) return { ok: false, code: 'missing_text', field: 'content' };
  if (!out.source_url) return { ok: false, code: 'missing_source_url', field: 'source_url' };
  return { ok: true, item: out };
}

/** Dấu vân tay nội dung để nhận ra cùng một tin đăng lại ở nguồn khác: chữ bỏ dấu, bỏ link, ghép tỉnh đi/đến. */
export async function fingerprintOf(it: Item): Promise<string> {
  const text = norm(String(it.content || it.title || '').replace(/https?:\/\/\S+/g, ' ')).trim().slice(0, 400);
  const route = norm(`${it.origin_province || ''} ${it.destination_province || ''}`).trim();
  return (await sha256Hex(`${route}|${text}`)).slice(0, 32);
}

const DETAIL_KEYS = ['source_name', 'source_type', 'group_name', 'group_url', 'origin_province', 'origin_district', 'origin_address',
  'destination_province', 'destination_district', 'destination_address', 'cargo_type', 'cargo_weight_kg', 'cargo_volume_m3',
  'vehicle_type', 'vehicle_capacity_tons', 'vehicle_quantity', 'transport_date', 'pickup_time', 'expected_price', 'currency',
  'distance_km', 'urgency', 'contact_name', 'contact_phone', 'contact_channel', 'contact_url', 'crawled_at', 'confidence_score'];

// ---------- Telegram (tái dùng bot + nhóm hiện có) ----------
type SendResult = 'sent' | 'failed' | 'unknown' | 'skipped';
async function sendTelegram(env: Env, text: string): Promise<SendResult> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return 'skipped';
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: text.slice(0, 4000), disable_web_page_preview: true }),
      signal: AbortSignal.timeout(Number(env.TELEGRAM_TIMEOUT_MS) || 10_000),
    });
    // Telegram trả lỗi rõ ràng → chắc chắn chưa gửi, được thử lại. Mất kết nối/hết giờ → không biết đã gửi chưa, không tự gửi lại.
    return r.ok ? 'sent' : 'failed';
  } catch { return 'unknown'; }
}

interface NotifyRow { id: number; url: string; title: string | null; snippet: string | null; route: string | null; score: number; details: string | null; source_key: string; lead_type: string | null }

function lineOf(p: NotifyRow, i: number): string {
  let d: Item = {};
  try { d = JSON.parse(p.details || '{}'); } catch { /* bỏ qua */ }
  const route = [d.origin_province, d.destination_province].filter(Boolean).join(' → ') || p.route || '';
  const extra = [
    d.cargo_type, d.cargo_weight_kg != null ? `${d.cargo_weight_kg} kg` : null,
    d.vehicle_type, d.vehicle_capacity_tons != null ? `xe ${d.vehicle_capacity_tons} tấn` : null,
    d.transport_date ? `ngày ${d.transport_date}` : null,
  ].filter(Boolean).join(' · ');
  const phone = d.contact_phone ? `\nSĐT: ${d.contact_phone}${d.contact_name ? ` (${d.contact_name})` : ''}` : '';
  return `${i + 1}. [${p.score}] ${route}${extra ? `\n${extra}` : ''}\n${(p.title || p.snippet || '').slice(0, 160)}${phone}\n${p.url}`;
}

/** Gửi Telegram cho các tin đang chờ. Giành quyền gửi bằng UPDATE có điều kiện để hai lần chạy song song không gửi trùng. */
export async function deliverPending(env: Env, ids: number[] | null, origin = ''): Promise<Record<SendResult, number>> {
  const out: Record<SendResult, number> = { sent: 0, failed: 0, unknown: 0, skipped: 0 };
  const where = ids ? `id IN (${ids.map(() => '?').join(',')}) AND ` : '';
  if (ids && !ids.length) return out;
  const claimed = await env.DB.prepare(
    `UPDATE watch_posts SET notify_state = 'sending', notify_attempts = notify_attempts + 1
     WHERE ${where}source_key IS NOT NULL AND (notify_state = 'pending' OR (notify_state = 'failed' AND notify_attempts < ?))
     RETURNING id, url, title, snippet, route, score, details, source_key, lead_type`,
  ).bind(...(ids || []), TELEGRAM_MAX_ATTEMPTS).all<NotifyRow>();
  const rows = claimed.results;
  if (!rows.length) return out;
  const admin = origin ? `${origin}/admin/` : env.ADMIN_URL || 'trang quản trị → Tin cần xe';
  let res: SendResult = 'skipped';
  for (let i = 0; i < rows.length; i += 8) {
    const part = rows.slice(i, i + 8);
    const src = [...new Set(part.map((p) => p.source_key))].join(', ');
    res = await sendTelegram(env, `🚚 ${part.length} tin hàng cần xe (nguồn: ${src})\n\n${part.map(lineOf).join('\n\n')}\n\nXem và trả lời: ${admin}`);
    out[res] += part.length;
    const state = res === 'sent' ? 'sent' : res;
    await env.DB.prepare(`UPDATE watch_posts SET notify_state = ?, alerted = ? WHERE id IN (${part.map(() => '?').join(',')})`)
      .bind(state, res === 'sent' ? 1 : 0, ...part.map((p) => p.id)).run();
  }
  return out;
}

// ---------- Import ----------
function isTestSource(source: string) { return source === 'example' || source.startsWith('example-') || source.startsWith('test-'); }

async function handleImport(req: Request, env: Env, origin: string): Promise<Response> {
  const body = await readBody(req);
  if (!body.ok) return err(body.status, body.code);
  const b = body.data;
  if (typeof b.schema_version !== 'string' || !/^1(\.\d+)?$/.test(b.schema_version)) return err(422, 'unsupported_schema_version', { supported: API_VERSION });
  const source = typeof b.source_id === 'string' ? b.source_id : '';
  if (!SOURCE_RE.test(source)) return err(422, 'invalid_source_id');
  const runId = str(b.run_id, 100) || null;
  const dryRun = b.dry_run === true;
  const testSource = isTestSource(source) || b.test === true;
  if (testSource && env.ENVIRONMENT === 'production' && !dryRun) return err(422, 'test_data_not_allowed_in_production');
  if (!Array.isArray(b.items)) return err(422, 'items_required');
  if (b.items.length > MAX_BATCH) return err(413, 'batch_too_large', { max_batch: MAX_BATCH });
  const maxAgeH = num(b.max_age_hours, 1, 24 * 90) ?? 24 * 7;
  const notifyMaxAgeH = Number(env.CRAWLER_NOTIFY_MAX_AGE_HOURS) || 24;
  const notifyUndated = env.CRAWLER_NOTIFY_UNDATED === 'true';
  const now = Date.now(); const nowS = nowIso();

  const results: ItemResult[] = [];
  type Prepared = { index: number; it: Item; urlHash: string; fp: string; contentHash: string; sc: ReturnType<typeof scorePost>; leadType: string; flags: string[] };
  const prepared: Prepared[] = [];
  const seenExt = new Set<string>();
  for (let i = 0; i < b.items.length; i++) {
    const v = validateItem(b.items[i]);
    const extId = (b.items[i] as Item | null)?.external_id;
    if (!v.ok) { results.push({ index: i, external_id: typeof extId === 'string' ? extId.slice(0, 200) : null, status: 'rejected', code: v.code, field: v.field, retryable: false }); continue; }
    const it = v.item;
    if (seenExt.has(it.external_id as string)) { results.push({ index: i, external_id: it.external_id as string, status: 'duplicate', code: 'duplicate_in_batch' }); continue; }
    seenExt.add(it.external_id as string);
    // Độ mới: tin hết hạn hoặc đăng quá lâu thì không lưu
    const posted = it.posted_at ? Date.parse(it.posted_at as string) : null;
    if ((it.expires_at && Date.parse(it.expires_at as string) < now) || (posted !== null && now - posted > maxAgeH * 3600_000)) {
      results.push({ index: i, external_id: it.external_id as string, status: 'expired' }); continue;
    }
    const text = `${it.title || ''}. ${it.content || ''} ${it.origin_province || ''} ${it.destination_province || ''}`;
    const sc = scorePost(text);
    const flags = it.flags as string[];
    let leadType = it.lead_type as string;
    if (leadType === 'UNKNOWN') leadType = sc.offer ? 'ADVERTISEMENT' : sc.need ? 'CARGO_REQUEST' : 'UNKNOWN';
    if (leadType === 'CARGO_REQUEST' && sc.offer && !flags.includes('SUSPICIOUS')) flags.push('SUSPICIOUS');
    const url = canonicalUrl(it.source_url as string);
    prepared.push({
      index: i, it, sc, leadType, flags,
      urlHash: await sha(url),
      fp: await fingerprintOf(it),
      contentHash: (await sha256Hex(`${it.title || ''}|${it.content || ''}|${JSON.stringify(DETAIL_KEYS.map((k) => it[k] ?? null))}`)).slice(0, 32),
    });
    it.source_url = url;
  }

  // Tra cứu tin đã có: 3 truy vấn cho cả lô (tiết kiệm lượt đọc D1)
  const byExt = new Map<string, { id: number; content_hash: string | null }>();
  const byUrl = new Map<string, number>(); const byFp = new Map<string, number>();
  if (prepared.length) {
    const ph = prepared.map(() => '?').join(',');
    const [a, c, d] = await env.DB.batch([
      env.DB.prepare(`SELECT id, external_id, content_hash FROM watch_posts WHERE source_key = ? AND external_id IN (${ph})`).bind(source, ...prepared.map((p) => p.it.external_id)),
      env.DB.prepare(`SELECT id, url_hash FROM watch_posts WHERE url_hash IN (${ph})`).bind(...prepared.map((p) => p.urlHash)),
      env.DB.prepare(`SELECT id, fingerprint FROM watch_posts WHERE fingerprint IN (${ph}) AND found_at > ?`).bind(...prepared.map((p) => p.fp), new Date(now - 30 * 86400_000).toISOString()),
    ]);
    for (const r of a.results as { id: number; external_id: string; content_hash: string | null }[]) byExt.set(r.external_id, r);
    for (const r of c.results as { id: number; url_hash: string }[]) byUrl.set(r.url_hash, r.id);
    for (const r of d.results as { id: number; fingerprint: string }[]) byFp.set(r.fingerprint, r.id);
  }

  const stmts: D1PreparedStatement[] = [];
  const inserts: { p: Prepared; notify: string; res: ItemResult; stmt: number }[] = [];
  for (const p of prepared) {
    const { it } = p; const ext = it.external_id as string;
    const details = JSON.stringify(Object.fromEntries(DETAIL_KEYS.filter((k) => it[k] !== null && it[k] !== undefined).map((k) => [k, it[k]])));
    const snippet = String(it.content || it.title || '').slice(0, 1000);
    const title = (it.title as string | null) || String(it.content || '').slice(0, 140);
    const lastSeen = (it.last_seen_at as string) || nowS;
    // Quảng cáo / không liên quan → mục "Tin bị loại" 14 ngày, không báo
    if (p.leadType === 'ADVERTISEMENT' || p.leadType === 'IRRELEVANT') {
      results.push({ index: p.index, external_id: ext, status: 'filtered', code: p.leadType.toLowerCase() });
      if (!dryRun) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO watch_rejects (source_id, url, url_hash, title, snippet, published_at, found_at, score, route, reason) VALUES (NULL,?,?,?,?,?,?,?,?,?)')
        .bind(it.source_url, p.urlHash, title, snippet.slice(0, 600), it.posted_at, nowS, p.sc.score, p.sc.route, `Crawler ${source}: ${p.leadType === 'ADVERTISEMENT' ? 'quảng cáo' : 'không liên quan'}`));
      continue;
    }
    const old = byExt.get(ext);
    if (old) {
      if (old.content_hash !== p.contentHash) {
        results.push({ index: p.index, external_id: ext, status: 'updated', id: old.id });
        if (!dryRun) stmts.push(env.DB.prepare('UPDATE watch_posts SET title = ?, snippet = ?, details = ?, flags = ?, lead_type = ?, content_hash = ?, updated_at = ?, last_seen_at = ?, expires_at = ?, score = ?, route = ?, reasons = ? WHERE id = ?')
          .bind(title, snippet, details, p.flags.join(','), p.leadType, p.contentHash, nowS, lastSeen, it.expires_at, p.sc.score, p.sc.route, p.sc.reasons.join('; '), old.id));
      } else {
        results.push({ index: p.index, external_id: ext, status: 'duplicate', id: old.id });
        if (!dryRun) stmts.push(env.DB.prepare('UPDATE watch_posts SET last_seen_at = ? WHERE id = ?').bind(lastSeen, old.id));
      }
      continue;
    }
    const other = byUrl.get(p.urlHash) ?? byFp.get(p.fp);
    if (other !== undefined) {
      results.push({ index: p.index, external_id: ext, status: 'duplicate', id: other, code: byUrl.has(p.urlHash) ? 'same_url' : 'same_content' });
      if (!dryRun) stmts.push(env.DB.prepare('UPDATE watch_posts SET last_seen_at = ? WHERE id = ?').bind(lastSeen, other));
      continue;
    }
    // Có được báo Telegram không
    const posted = it.posted_at ? Date.parse(it.posted_at as string) : null;
    const fresh = posted !== null ? now - posted <= notifyMaxAgeH * 3600_000 : notifyUndated;
    const hasRoute = !!(it.origin_province || it.destination_province || p.sc.route);
    const eligible = p.leadType === 'CARGO_REQUEST' && fresh && hasRoute && !p.flags.includes('SUSPICIOUS');
    const notify = !eligible ? 'none' : testSource ? 'test' : 'pending';
    const res: ItemResult = { index: p.index, external_id: ext, status: 'inserted' };
    results.push(res);
    inserts.push({ p, notify, res, stmt: stmts.length });
    byUrl.set(p.urlHash, -1); byFp.set(p.fp, -1);
    if (!dryRun) stmts.push(env.DB.prepare(`INSERT INTO watch_posts (source_id, url, url_hash, title, snippet, published_at, found_at, score, route, reasons, alerted,
        source_key, external_id, lead_type, flags, details, fingerprint, content_hash, last_seen_at, updated_at, expires_at, notify_state, crawler_run)
        VALUES (NULL,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id`)
      .bind(it.source_url, p.urlHash, title, snippet, it.posted_at, nowS, p.sc.score, p.sc.route, p.sc.reasons.join('; '),
        source, ext, p.leadType, p.flags.join(','), details, p.fp, p.contentHash, lastSeen, nowS, it.expires_at, notify, runId));
  }

  let notified: Record<string, number> | null = null;
  if (!dryRun && stmts.length) {
    try {
      const out = await env.DB.batch(stmts);
      // gắn id cho các dòng vừa chèn; chèn bị bỏ qua do lần ghi song song → coi như trùng
      for (const x of inserts) {
        const row = (out[x.stmt]?.results as { id?: number }[] | undefined)?.[0];
        if (row && typeof row.id === 'number') x.res.id = row.id;
        else { x.res.status = 'duplicate'; x.res.code = 'concurrent_insert'; }
      }
      const pendingIds = inserts.filter((x) => x.notify === 'pending' && x.res.id !== undefined).map((x) => x.res.id as number);
      notified = await deliverPending(env, pendingIds, origin);
    } catch (e) {
      console.error('crawler_import_db_error', String((e as Error)?.message).slice(0, 120));
      for (const r of results) if (['inserted', 'updated', 'duplicate', 'filtered'].includes(r.status) && r.code !== 'duplicate_in_batch') { r.status = 'retryable'; r.code = 'storage_error'; r.retryable = true; delete r.id; }
    }
  }

  results.sort((a, c) => a.index - c.index);
  const count = (s: string) => results.filter((r) => r.status === s).length;
  const summary = {
    api_version: API_VERSION, run_id: runId, dry_run: dryRun,
    received_count: b.items.length, inserted_count: count('inserted'), updated_count: count('updated'), duplicate_count: count('duplicate'),
    rejected_count: count('rejected'), retryable_count: count('retryable'), expired_count: count('expired'), filtered_count: count('filtered'),
    notification: notified, results,
    errors: results.filter((r) => r.status === 'rejected' || r.status === 'retryable').map((r) => ({ index: r.index, external_id: r.external_id, code: r.code, field: r.field, retryable: !!r.retryable })),
  };
  console.log('crawler_import', JSON.stringify({ source, run: runId, dry: dryRun, n: b.items.length, ins: summary.inserted_count, upd: summary.updated_count, dup: summary.duplicate_count, rej: summary.rejected_count, retry: summary.retryable_count }));
  return json(summary, summary.retryable_count && summary.retryable_count === b.items.length ? 503 : 200);
}

async function sha(s: string) { return (await sha256Hex(s)).slice(0, 24); }

async function readBody(req: Request): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; code: string }> {
  if (!(req.headers.get('content-type') || '').includes('application/json')) return { ok: false, status: 415, code: 'json_required' };
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return { ok: false, status: 413, code: 'body_too_large' };
  const text = await req.text();
  if (text.length > MAX_BODY) return { ok: false, status: 413, code: 'body_too_large' };
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? { ok: true, data: v } : { ok: false, status: 400, code: 'invalid_json' };
  } catch { return { ok: false, status: 400, code: 'invalid_json' }; }
}

// ---------- Lần chạy ----------
const STAT_KEYS = ['fetched', 'parsed', 'valid', 'sent', 'inserted', 'updated', 'duplicate', 'expired', 'filtered', 'rejected', 'retryable', 'errors', 'duration_ms', 'expected_interval_minutes'];
async function handleRun(req: Request, env: Env): Promise<Response> {
  const body = await readBody(req);
  if (!body.ok) return err(body.status, body.code);
  const b = body.data;
  const source = typeof b.source_id === 'string' ? b.source_id : '';
  if (!SOURCE_RE.test(source)) return err(422, 'invalid_source_id');
  const runId = str(b.run_id, 100);
  if (!runId) return err(422, 'run_id_required');
  if (!(RUN_STATUSES as readonly unknown[]).includes(b.status)) return err(422, 'invalid_status');
  const startedAt = isoTime(b.started_at) || nowIso();
  const finishedAt = isoTime(b.finished_at) ?? null;
  const st = (b.stats && typeof b.stats === 'object' ? b.stats : {}) as Record<string, unknown>;
  const stats: Record<string, number | string | boolean> = {};
  for (const k of STAT_KEYS) { const v = num(st[k], 0, 1e9); if (typeof v === 'number') stats[k] = Math.round(v); }
  if (b.dry_run === true) stats.dry_run = true;
  const errorCode = str(b.error_code, 60);
  if (errorCode) stats.error_code = errorCode;
  const error = errorCode ? `${errorCode}${b.error_message ? ': ' + String(b.error_message).slice(0, 150) : ''}` : null;
  const existing = await env.DB.prepare('SELECT id, source_key FROM scan_runs WHERE run_ref = ?').bind(runId).first<{ id: number; source_key: string }>();
  if (existing && existing.source_key !== source) return err(409, 'run_id_conflict');
  const checked = Number(stats.fetched || 0); const found = Number(stats.inserted || 0);
  if (existing) {
    await env.DB.prepare('UPDATE scan_runs SET status = ?, finished_at = ?, checked = ?, found = ?, error = ?, stats = ? WHERE id = ?')
      .bind(b.status, finishedAt, checked, found, error, JSON.stringify(stats), existing.id).run();
  } else {
    await env.DB.prepare("INSERT INTO scan_runs (kind, started_at, finished_at, checked, found, alerted, error, source_key, run_ref, status, stats) VALUES ('crawler',?,?,?,?,0,?,?,?,?,?) ON CONFLICT(run_ref) DO NOTHING")
      .bind(startedAt, finishedAt, checked, found, error, source, runId, b.status, JSON.stringify(stats)).run();
  }
  return json({ ok: true, run_id: runId, status: b.status }, existing ? 200 : 201);
}

// ---------- Checkpoint (bền vững trong D1, có phiên bản để hai lần chạy song song không ghi đè nhau) ----------
async function handleCheckpoint(req: Request, env: Env, url: URL): Promise<Response> {
  if (req.method === 'GET') {
    const source = url.searchParams.get('source_id') || '';
    if (!SOURCE_RE.test(source)) return err(422, 'invalid_source_id');
    const row = await env.DB.prepare('SELECT value FROM scan_state WHERE key = ?').bind('crawler_ckpt:' + source).first<{ value: string }>();
    if (!row) return json({ source_id: source, version: 0, checkpoint: null, updated_at: null, run_id: null });
    const v = JSON.parse(row.value);
    return json({ source_id: source, version: v.version, checkpoint: v.checkpoint, updated_at: v.updated_at, run_id: v.run_id ?? null });
  }
  const body = await readBody(req);
  if (!body.ok) return err(body.status, body.code);
  const b = body.data;
  const source = typeof b.source_id === 'string' ? b.source_id : '';
  if (!SOURCE_RE.test(source)) return err(422, 'invalid_source_id');
  if (!b.checkpoint || typeof b.checkpoint !== 'object' || Array.isArray(b.checkpoint)) return err(422, 'checkpoint_object_required');
  const ckText = JSON.stringify(b.checkpoint);
  if (ckText.length > 4096) return err(413, 'checkpoint_too_large', { max_bytes: 4096 });
  const expected = num(b.expected_version, 0, 1e12);
  if (expected === undefined) return err(422, 'invalid_expected_version');
  const key = 'crawler_ckpt:' + source;
  const row = await env.DB.prepare('SELECT value FROM scan_state WHERE key = ?').bind(key).first<{ value: string }>();
  const cur = row ? (JSON.parse(row.value).version as number) : 0;
  if (expected !== null && expected !== cur) return err(409, 'checkpoint_version_conflict', { current_version: cur });
  const next = { version: cur + 1, checkpoint: b.checkpoint, updated_at: nowIso(), run_id: str(b.run_id, 100) };
  // Ghi có điều kiện: chỉ thành công nếu phiên bản chưa bị lần chạy khác đổi trong lúc này
  const res = row
    ? await env.DB.prepare("UPDATE scan_state SET value = ? WHERE key = ? AND json_extract(value, '$.version') = ?").bind(JSON.stringify(next), key, cur).run()
    : await env.DB.prepare('INSERT INTO scan_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING').bind(key, JSON.stringify(next)).run();
  if (!res.meta.changes) return err(409, 'checkpoint_version_conflict');
  return json({ source_id: source, version: next.version, updated_at: next.updated_at });
}

// ---------- Theo dõi nguồn ----------
export async function sourceStatus(env: Env) {
  const runs = await env.DB.prepare(
    `SELECT source_key, status, started_at, finished_at, error, stats FROM scan_runs
     WHERE kind = 'crawler' AND started_at > ? ORDER BY id DESC LIMIT 500`,
  ).bind(new Date(Date.now() - 14 * 86400_000).toISOString()).all<{ source_key: string; status: string; started_at: string; finished_at: string | null; error: string | null; stats: string | null }>();
  const by = new Map<string, typeof runs.results>();
  for (const r of runs.results) { if (!by.has(r.source_key)) by.set(r.source_key, []); by.get(r.source_key)!.push(r); }
  const ck = await env.DB.prepare("SELECT key, value FROM scan_state WHERE key LIKE 'crawler_ckpt:%'").all<{ key: string; value: string }>();
  const ckMap = new Map(ck.results.map((r) => [r.key.slice('crawler_ckpt:'.length), JSON.parse(r.value)]));
  const keys = new Set([...by.keys(), ...ckMap.keys()]);
  return [...keys].sort().map((k) => {
    const rs = by.get(k) || [];
    const done = rs.filter((r) => r.status !== 'running');
    const ok = done.filter((r) => r.status === 'success' || r.status === 'partial');
    const st = (r?: { stats: string | null }) => { try { return JSON.parse(r?.stats || '{}'); } catch { return {}; } };
    const last = rs[0]; const lastOk = ok[0]; const lastErr = done.find((r) => r.status === 'failed' || r.status === 'blocked');
    const recent = done.slice(0, 5);
    return {
      source_id: k,
      last_run_at: last?.started_at ?? null, last_status: last?.status ?? null,
      last_success_at: lastOk?.finished_at ?? lastOk?.started_at ?? null,
      last_error_at: lastErr?.started_at ?? null, last_error: lastErr?.error ?? null,
      runs_14d: rs.length, success_rate_14d: done.length ? Math.round((ok.length / done.length) * 100) / 100 : null,
      last_stats: st(last),
      consecutive_zero_fetch: recent.length >= 3 && recent.every((r) => !Number(st(r).fetched)),
      expected_interval_minutes: Number(st(last).expected_interval_minutes) || null,
      checkpoint_version: ckMap.get(k)?.version ?? 0, checkpoint_updated_at: ckMap.get(k)?.updated_at ?? null,
    };
  });
}

/**
 * Gọi từ Cron (6–22h, 2 tiếng/lần): gửi lại Telegram thất bại, phát hiện crawler ngừng chạy / liên tục 0 tin,
 * dọn lần chạy cũ. Mỗi cảnh báo chỉ gửi một lần cho đến khi nguồn chạy lại bình thường.
 */
export async function crawlerMaintenance(env: Env, origin = '') {
  const resent = await deliverPending(env, null, origin);
  const alerts: string[] = [];
  const stateRows = await env.DB.prepare("SELECT key, value FROM scan_state WHERE key LIKE 'crawler_alert:%'").all<{ key: string; value: string }>();
  const alerted = new Map(stateRows.results.map((r) => [r.key, r.value]));
  const stmts: D1PreparedStatement[] = [];
  for (const s of await sourceStatus(env)) {
    const interval = s.expected_interval_minutes;
    const lastAt = s.last_run_at ? Date.parse(s.last_run_at) : 0;
    const problems: string[] = [];
    if (interval && Date.now() - lastAt > Math.max(3 * interval, 180) * 60_000) problems.push(`không chạy từ ${s.last_run_at} (lịch ${interval} phút/lần)`);
    if (s.consecutive_zero_fetch) problems.push('nhiều lần liền thu được 0 tin (nguồn đổi cấu trúc hoặc bị chặn?)');
    if (s.last_status === 'blocked') problems.push('nguồn chặn truy cập tự động, adapter đã dừng');
    const key = 'crawler_alert:' + s.source_id;
    const sig = problems.join('|');
    if (problems.length && alerted.get(key) !== sig) {
      alerts.push(`• ${s.source_id}: ${problems.join('; ')}`);
      stmts.push(env.DB.prepare('INSERT INTO scan_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, sig));
    } else if (!problems.length && alerted.has(key)) stmts.push(env.DB.prepare('DELETE FROM scan_state WHERE key = ?').bind(key));
  }
  stmts.push(env.DB.prepare("DELETE FROM scan_runs WHERE kind = 'crawler' AND started_at < ?").bind(new Date(Date.now() - 90 * 86400_000).toISOString()));
  if (alerts.length) await sendTelegram(env, `⚠️ Crawler cần kiểm tra\n${alerts.join('\n')}`);
  await env.DB.batch(stmts);
  return { resent, alerts: alerts.length };
}

// ---------- Định tuyến ----------
export async function handleCrawlerApi(req: Request, env: Env, path: string): Promise<Response> {
  const url = new URL(req.url);
  if (!path.startsWith(PREFIX + '/')) return err(404, 'unknown_api_version', { supported: [PREFIX] });
  if (!env.CRAWLER_API_KEY) return err(503, 'crawler_api_disabled');
  if (!(await authorized(req, env))) return err(401, 'unauthorized');
  const keyId = (await sha256Hex(req.headers.get('authorization') || '')).slice(0, 16);
  if (!(await rateLimit(env.DB, 'crawler', keyId, env.RATE_LIMIT_SALT || 'crawler', RATE_PER_MIN, 60))) return err(429, 'rate_limited', { retry_after_seconds: 60 });
  const p = path.slice(PREFIX.length);
  const m = req.method;
  const origin = env.ADMIN_URL ? new URL(env.ADMIN_URL).origin : '';
  if (p === '/health' && m === 'GET') {
    const db = await env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>().then(() => true, () => false);
    return json({ ok: db, api_version: API_VERSION, environment: env.ENVIRONMENT, db, time: nowIso(), limits: { max_batch: MAX_BATCH, max_body_bytes: MAX_BODY, rate_per_minute: RATE_PER_MIN } }, db ? 200 : 503);
  }
  if (p === '/leads/import' && m === 'POST') return handleImport(req, env, origin);
  if (p === '/runs' && m === 'POST') return handleRun(req, env);
  if (p === '/checkpoints' && (m === 'GET' || m === 'POST')) return handleCheckpoint(req, env, url);
  if (p === '/sources' && m === 'GET') return json({ sources: await sourceStatus(env), notify: { max_age_hours: Number(env.CRAWLER_NOTIFY_MAX_AGE_HOURS) || 24, undated: env.CRAWLER_NOTIFY_UNDATED === 'true' } });
  return err(['/health', '/leads/import', '/runs', '/checkpoints', '/sources'].includes(p) ? 405 : 404, ['/health', '/leads/import', '/runs', '/checkpoints', '/sources'].includes(p) ? 'method_not_allowed' : 'not_found');
}
