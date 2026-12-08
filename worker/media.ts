// Ảnh & video hoạt động thực tế: lưu trong D1 riêng (MEDIA_DB), không tốn phí dịch vụ lưu trữ khác.
// Ảnh/video được NÉN TRÊN TRÌNH DUYỆT của người quản trị trước khi tải lên (xem media-admin-ui.ts),
// rồi gửi từng khúc ≤ 1,5 MB. Worker chỉ kiểm tra, ghép và phát lại (hỗ trợ Range để tua video).
import type { Env } from './env';
import type { Session } from './auth';
import { json, nowIso, readJson } from './http';

export const CHUNK = 1_536_000;
const MB = 1_000_000;
/** Mặc định 450 MB: gói D1 miễn phí cho tối đa 500 MB/CSDL, chừa chỗ cho chỉ mục. Đổi bằng biến MEDIA_QUOTA_MB. */
export const quotaBytes = (env: Env) => Math.max(10, Number(env.MEDIA_QUOTA_MB) || 450) * MB;

type Kind = 'image' | 'video' | 'youtube';
type PartInfo = { mime: string; bytes: number; chunks: number };
export interface MediaRow {
  id: number; kind: Kind; status: string; caption: string | null; place: string | null; taken_at: string | null; youtube_id: string | null;
  width: number | null; height: number | null; duration_s: number | null; bytes: number; original_bytes: number | null; parts: string;
  featured: number; sort_order: number; created_by: string | null; created_at: string; updated_at: string;
}

// Phần file cho phép theo loại, định dạng và dung lượng tối đa (sau khi nén)
const IMG_MIME = ['image/webp', 'image/jpeg', 'image/png'];
const PART_RULES: Record<'image' | 'video', Record<string, { mimes: string[]; max: number }>> = {
  image: { full: { mimes: IMG_MIME, max: 4 * MB }, thumb: { mimes: IMG_MIME, max: 800_000 } },
  video: { video: { mimes: ['video/mp4', 'video/webm'], max: 100 * MB }, poster: { mimes: IMG_MIME, max: 800_000 } },
};
const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'video/webm': 'webm' };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const dateOk = (v: string) => /^\d{4}-\d{2}(-\d{2})?$/.test(v);

/** Nhận link YouTube (watch, youtu.be, shorts, embed, live) hoặc mã 11 ký tự. */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || '';
    const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([\w-]{11})/);
    if (!id && m) id = m[2];
  }
  return /^[\w-]{11}$/.test(id) ? id : null;
}

const parseParts = (r: MediaRow): Record<string, PartInfo> => { try { return JSON.parse(r.parts || '{}'); } catch { return {}; } };
const partUrl = (r: MediaRow, part: string) => {
  const p = parseParts(r)[part];
  return p ? `/media/${r.id}/${part}.${EXT[p.mime] || 'bin'}?v=${encodeURIComponent(r.updated_at.replace(/\D/g, '').slice(0, 14))}` : '';
};

export interface PublicItem { id: number; kind: Kind; caption: string; place: string; taken_at: string; width: number | null; height: number | null; featured: boolean; thumb: string; src: string; youtube_id?: string | null; duration_s?: number | null }
export function publicItem(r: MediaRow): PublicItem {
  const base = { id: r.id, kind: r.kind, caption: r.caption || '', place: r.place || '', taken_at: r.taken_at || '', width: r.width, height: r.height, featured: !!r.featured };
  if (r.kind === 'youtube') return { ...base, youtube_id: r.youtube_id, thumb: `https://i.ytimg.com/vi/${r.youtube_id}/hqdefault.jpg`, src: '' };
  if (r.kind === 'video') return { ...base, duration_s: r.duration_s, thumb: partUrl(r, 'poster'), src: partUrl(r, 'video') };
  return { ...base, thumb: partUrl(r, 'thumb'), src: partUrl(r, 'full') };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmtDate = (d: string) => { const m = d.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/); return m ? (m[3] ? `${m[3]}/${m[2]}/${m[1]}` : `${m[2]}/${m[1]}`) : ''; };
const fmtDur = (s: number | null | undefined) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

/** HTML các ô ảnh/video, dùng cho trang /hinh-anh-video/ (chèn sẵn phía máy chủ, tốt cho SEO) và khối trang chủ. */
export function renderMediaItems(rows: MediaRow[]): string {
  return rows.map((r) => {
    const it = publicItem(r);
    const label = it.caption || (it.kind === 'image' ? 'Ảnh hoạt động' : 'Video hoạt động');
    const meta = [it.place, fmtDate(it.taken_at)].filter(Boolean).join(' · ');
    const w = it.width && it.height ? ` width="${Math.min(640, it.width)}" height="${Math.round((Math.min(640, it.width) * it.height) / it.width)}"` : '';
    const data = it.kind === 'youtube' ? `data-yt="${esc(it.youtube_id)}"` : `data-src="${esc(it.src)}"`;
    const badge = it.kind === 'image' ? '' : `<span class="media-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg></span>${it.kind === 'video' && fmtDur(it.duration_s) ? `<span class="media-dur">${fmtDur(it.duration_s)}</span>` : ''}`;
    return `<figure class="media-item media-${it.kind}" data-kind="${it.kind}" ${data} data-caption="${esc(label)}">`
      + `<button type="button" class="media-open" aria-label="${it.kind === 'image' ? 'Xem ảnh lớn' : 'Xem video'}: ${esc(label)}">`
      + (it.thumb ? `<img src="${esc(it.thumb)}" alt="${esc(label)}" loading="lazy" decoding="async"${w}>` : '')
      + badge + '</button>'
      + (it.caption || meta ? `<figcaption>${esc(it.caption)}${meta ? `<small>${esc(meta)}</small>` : ''}</figcaption>` : '')
      + '</figure>';
  }).join('');
}

const VISIBLE_SQL = "SELECT * FROM media_items WHERE status = 'VISIBLE' ORDER BY sort_order, id DESC";
export async function listVisible(env: Env, limit = 200, homeOnly = false): Promise<MediaRow[]> {
  if (!env.MEDIA_DB) return [];
  if (homeOnly) {
    const f = await env.MEDIA_DB.prepare("SELECT * FROM media_items WHERE status = 'VISIBLE' AND featured = 1 ORDER BY sort_order, id DESC LIMIT ?").bind(limit).all<MediaRow>();
    if (f.results.length) return f.results;
  }
  return (await env.MEDIA_DB.prepare(VISIBLE_SQL + ' LIMIT ?').bind(limit).all<MediaRow>()).results;
}

/** GET /api/media?home=1&limit=6 — danh sách công khai (đã hiện) kèm HTML dựng sẵn. */
export async function handlePublicMediaApi(req: Request, env: Env): Promise<Response> {
  const u = new URL(req.url);
  const limit = Math.min(60, Math.max(1, Number(u.searchParams.get('limit')) || 12));
  try {
    const rows = await listVisible(env, limit, u.searchParams.get('home') === '1');
    return json({ items: rows.map(publicItem), html: renderMediaItems(rows) }, 200, { 'Cache-Control': 'public, max-age=60' });
  } catch (e) {
    console.error('media_list_error', String((e as Error)?.message).slice(0, 120));
    return json({ items: [], html: '' }, 200, { 'Cache-Control': 'no-store' });
  }
}

/** /hinh-anh-video/: lấy trang tĩnh rồi chèn sẵn ảnh/video (máy tìm kiếm thấy ngay, không cần chạy JS). */
export async function servePublicGallery(req: Request, env: Env): Promise<Response> {
  const page = await env.ASSETS.fetch(req);
  if (page.status !== 200 || !(page.headers.get('content-type') || '').includes('text/html')) return page;
  let rows: MediaRow[] = [];
  try { rows = await listVisible(env, 300); } catch (e) { console.error('media_page_error', String((e as Error)?.message).slice(0, 120)); }
  const res = new HTMLRewriter()
    .on('#media-grid', { element(el) { if (rows.length) el.setInnerContent(renderMediaItems(rows), { html: true }); } })
    .on('#media-count', { element(el) { if (rows.length) el.setInnerContent(`${rows.length} ảnh và video`); } })
    .transform(page);
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'public, max-age=60');
  return out;
}

/** GET /media/:id/:part.ext — phát file. Chỉ ảnh/video đang hiện, trừ khi là người quản trị (xem trước). Hỗ trợ Range. */
export async function serveMediaFile(req: Request, env: Env, path: string, isAdmin: () => Promise<boolean>): Promise<Response> {
  const m = path.match(/^\/media\/(\d+)\/(full|thumb|video|poster)(?:\.[a-z0-9]+)?$/);
  if (!m || !env.MEDIA_DB) return new Response('Not found', { status: 404 });
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const id = Number(m[1]);
  const part = m[2];
  const row = await env.MEDIA_DB.prepare('SELECT * FROM media_items WHERE id = ?').bind(id).first<MediaRow>();
  if (!row) return new Response('Not found', { status: 404 });
  const visible = row.status === 'VISIBLE';
  if (!visible && !(await isAdmin())) return new Response('Not found', { status: 404 });
  const info = parseParts(row)[part];
  if (!info) return new Response('Not found', { status: 404 });
  const total = info.bytes;
  const etag = `"m${id}-${part}-${row.updated_at.replace(/\D/g, '')}"`;
  const headers: Record<string, string> = {
    'Content-Type': info.mime,
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Cache-Control': visible ? 'public, max-age=604800' : 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });

  let start = 0;
  let end = total - 1;
  let status = 200;
  const range = req.headers.get('range');
  if (range) {
    const r = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!r || (!r[1] && !r[2])) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } });
    if (r[1]) { start = Number(r[1]); if (r[2]) end = Math.min(Number(r[2]), total - 1); }
    else { start = Math.max(0, total - Number(r[2])); }
    if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` } });
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  if (req.method === 'HEAD') return new Response(null, { status, headers });

  // Đọc từng khúc khi trình duyệt cần (không nạp cả video vào bộ nhớ)
  const db = env.MEDIA_DB;
  let seq = Math.floor(start / CHUNK);
  const last = Math.floor(end / CHUNK);
  const body = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (seq > last) { ctrl.close(); return; }
      const c = await db.prepare('SELECT data FROM media_chunks WHERE item_id = ? AND part = ? AND seq = ?').bind(id, part, seq).first<{ data: ArrayBuffer | number[] }>();
      if (!c) { ctrl.error(new Error('missing_chunk')); return; }
      let buf = c.data instanceof ArrayBuffer ? new Uint8Array(c.data) : new Uint8Array(c.data as number[]);
      const off = seq * CHUNK;
      const from = Math.max(0, start - off);
      const to = Math.min(buf.length, end - off + 1);
      buf = buf.subarray(from, to);
      seq++;
      ctrl.enqueue(buf);
    },
  });
  return new Response(body, { status, headers });
}

// ───────────── Quản trị ─────────────

async function usage(env: Env) {
  const r = await env.MEDIA_DB!.prepare('SELECT COALESCE(SUM(bytes),0) AS used, COUNT(*) AS n FROM media_items').first<{ used: number; n: number }>();
  return { used_bytes: r?.used || 0, quota_bytes: quotaBytes(env), count: r?.n || 0 };
}

const adminItem = (r: MediaRow) => ({ ...publicItem(r), status: r.status, bytes: r.bytes, original_bytes: r.original_bytes, sort_order: r.sort_order, created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at });

async function deleteItem(env: Env, id: number) {
  await env.MEDIA_DB!.batch([
    env.MEDIA_DB!.prepare('DELETE FROM media_chunks WHERE item_id = ?').bind(id),
    env.MEDIA_DB!.prepare('DELETE FROM media_items WHERE id = ?').bind(id),
  ]);
}

/** /api/admin/media/* — đã qua kiểm tra đăng nhập + CSRF ở admin-api.ts. */
export async function handleMediaAdminApi(req: Request, env: Env, s: Session, path: string): Promise<Response | null> {
  if (!env.MEDIA_DB) return json({ error: 'media_disabled', message: 'Chưa gắn CSDL ảnh/video (MEDIA_DB). Chạy lại workflow deploy.' }, 503);
  const db = env.MEDIA_DB;
  const m = req.method;

  if (path === '/api/admin/media' && m === 'GET') {
    // Dọn các lượt tải dở dang quá 1 ngày (mất mạng giữa chừng)
    const stale = await db.prepare("SELECT id FROM media_items WHERE status = 'UPLOADING' AND created_at < ?").bind(new Date(Date.now() - 86_400_000).toISOString()).all<{ id: number }>();
    for (const x of stale.results) await deleteItem(env, x.id);
    const rows = await db.prepare("SELECT * FROM media_items WHERE status != 'UPLOADING' ORDER BY sort_order, id DESC").all<MediaRow>();
    return json({ items: rows.results.map(adminItem), usage: await usage(env), chunk_size: CHUNK, can_delete: s.role === 'admin' });
  }

  if (path === '/api/admin/media' && m === 'POST') {
    const b = await readJson(req, 8_192);
    if (!b) return json({ error: 'bad_request' }, 400);
    const kind = b.kind as Kind;
    if (!['image', 'video', 'youtube'].includes(kind)) return json({ error: 'validation', errors: { kind: 'Loại không hợp lệ' } }, 422);
    const caption = str(b.caption, 300);
    const place = str(b.place, 120);
    const taken = str(b.taken_at, 10);
    if (taken && !dateOk(taken)) return json({ error: 'validation', errors: { taken_at: 'Ngày không hợp lệ' } }, 422);
    const now = nowIso();
    const minSort = (await db.prepare('SELECT COALESCE(MIN(sort_order),0) AS s FROM media_items').first<{ s: number }>())?.s ?? 0;
    const common = [caption || null, place || null, taken || null, b.featured ? 1 : 0, minSort - 1, s.user, now, now];

    if (kind === 'youtube') {
      const yid = youtubeId(str(b.youtube_url, 300));
      if (!yid) return json({ error: 'validation', errors: { youtube_url: 'Link YouTube không đúng. Dán link dạng https://youtu.be/… hoặc https://www.youtube.com/watch?v=…' } }, 422);
      const r = await db.prepare(`INSERT INTO media_items (kind, status, youtube_id, caption, place, taken_at, featured, sort_order, created_by, created_at, updated_at)
        VALUES ('youtube', 'VISIBLE', ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(yid, ...common).run();
      return json({ id: r.meta.last_row_id, status: 'VISIBLE' }, 201);
    }

    const rules = PART_RULES[kind];
    const inParts = (b.parts && typeof b.parts === 'object' ? b.parts : {}) as Record<string, { mime?: unknown; bytes?: unknown }>;
    const parts: Record<string, PartInfo> = {};
    const errors: Record<string, string> = {};
    for (const [name, rule] of Object.entries(rules)) {
      const p = inParts[name];
      const mime = str(p?.mime, 40).split(';')[0];
      const bytes = num(p?.bytes);
      if (!p || !rule.mimes.includes(mime)) { errors[name] = `Thiếu hoặc sai định dạng (${name})`; continue; }
      if (!bytes || bytes < 100) { errors[name] = 'File rỗng'; continue; }
      if (bytes > rule.max) { errors[name] = `File sau khi nén vẫn quá lớn (${(bytes / MB).toFixed(1)} MB, tối đa ${rule.max / MB} MB)`; continue; }
      parts[name] = { mime, bytes, chunks: Math.ceil(bytes / CHUNK) };
    }
    if (Object.keys(errors).length) return json({ error: 'validation', errors }, 422);
    const total = Object.values(parts).reduce((a, p) => a + p.bytes, 0);
    const u = await usage(env);
    if (u.used_bytes + total > u.quota_bytes) {
      return json({ error: 'quota', message: `Kho ảnh/video đã dùng ${(u.used_bytes / MB).toFixed(0)}/${(u.quota_bytes / MB).toFixed(0)} MB, không đủ chỗ cho file ${(total / MB).toFixed(1)} MB. Xóa bớt video cũ hoặc đưa video dài lên YouTube rồi dán link.` }, 413);
    }
    const r = await db.prepare(`INSERT INTO media_items (kind, status, width, height, duration_s, bytes, original_bytes, parts, caption, place, taken_at, featured, sort_order, created_by, created_at, updated_at)
      VALUES (?, 'UPLOADING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(kind, num(b.width), num(b.height), num(b.duration_s), total, num(b.original_bytes), JSON.stringify(parts), ...common).run();
    return json({ id: r.meta.last_row_id, chunk_size: CHUNK, parts }, 201);
  }

  // PUT /api/admin/media/:id/chunk/:part/:seq — nội dung nhị phân
  const cm = path.match(/^\/api\/admin\/media\/(\d+)\/chunk\/(full|thumb|video|poster)\/(\d+)$/);
  if (cm && m === 'PUT') {
    const [id, part, seq] = [Number(cm[1]), cm[2], Number(cm[3])];
    const row = await db.prepare('SELECT * FROM media_items WHERE id = ?').bind(id).first<MediaRow>();
    if (!row) return json({ error: 'not_found' }, 404);
    if (row.status !== 'UPLOADING') return json({ error: 'already_complete' }, 409);
    const info = parseParts(row)[part];
    if (!info || seq >= info.chunks) return json({ error: 'bad_chunk' }, 400);
    const expect = seq < info.chunks - 1 ? CHUNK : info.bytes - CHUNK * (info.chunks - 1);
    const declared = Number(req.headers.get('content-length') || expect);
    if (declared !== expect) return json({ error: 'bad_chunk_size', expect }, 400);
    const data = await req.arrayBuffer();
    if (data.byteLength !== expect) return json({ error: 'bad_chunk_size', expect }, 400);
    await db.prepare('INSERT OR REPLACE INTO media_chunks (item_id, part, seq, data) VALUES (?, ?, ?, ?)').bind(id, part, seq, data).run();
    return json({ ok: true });
  }

  const im = path.match(/^\/api\/admin\/media\/(\d+)(\/complete|\/move)?$/);
  if (!im) return null;
  const id = Number(im[1]);
  const row = await db.prepare('SELECT * FROM media_items WHERE id = ?').bind(id).first<MediaRow>();
  if (!row) return json({ error: 'not_found' }, 404);

  if (im[2] === '/complete' && m === 'POST') {
    if (row.status !== 'UPLOADING') return json({ ok: true, item: adminItem(row) });
    const got = await db.prepare('SELECT part, COUNT(*) AS n, SUM(LENGTH(data)) AS b FROM media_chunks WHERE item_id = ? GROUP BY part').bind(id).all<{ part: string; n: number; b: number }>();
    const parts = parseParts(row);
    for (const [name, p] of Object.entries(parts)) {
      const g = got.results.find((x) => x.part === name);
      if (!g || g.n !== p.chunks || g.b !== p.bytes) return json({ error: 'incomplete', part: name }, 409);
    }
    const b = (await readJson(req, 1024)) || {};
    const status = b.hidden ? 'HIDDEN' : 'VISIBLE';
    await db.prepare('UPDATE media_items SET status = ?, updated_at = ? WHERE id = ?').bind(status, nowIso(), id).run();
    const fresh = await db.prepare('SELECT * FROM media_items WHERE id = ?').bind(id).first<MediaRow>();
    return json({ ok: true, item: adminItem(fresh!) });
  }

  if (im[2] === '/move' && m === 'POST') {
    const b = await readJson(req, 1024);
    const dir = b?.dir === 'up' ? 'up' : b?.dir === 'down' ? 'down' : null;
    if (!dir) return json({ error: 'bad_request' }, 400);
    const list = (await db.prepare("SELECT id, sort_order FROM media_items WHERE status != 'UPLOADING' ORDER BY sort_order, id DESC").all<{ id: number; sort_order: number }>()).results;
    const i = list.findIndex((x) => x.id === id);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return json({ ok: true });
    // Đánh lại thứ tự liên tục rồi đổi chỗ hai mục
    [list[i], list[j]] = [list[j], list[i]];
    await db.batch(list.map((x, k) => db.prepare('UPDATE media_items SET sort_order = ? WHERE id = ?').bind(k, x.id)));
    return json({ ok: true });
  }

  if (!im[2] && m === 'PATCH') {
    const b = await readJson(req, 4096);
    if (!b) return json({ error: 'bad_request' }, 400);
    const sets: string[] = [];
    const args: unknown[] = [];
    if ('caption' in b) { sets.push('caption = ?'); args.push(str(b.caption, 300) || null); }
    if ('place' in b) { sets.push('place = ?'); args.push(str(b.place, 120) || null); }
    if ('taken_at' in b) {
      const t = str(b.taken_at, 10);
      if (t && !dateOk(t)) return json({ error: 'validation', errors: { taken_at: 'Ngày không hợp lệ' } }, 422);
      sets.push('taken_at = ?'); args.push(t || null);
    }
    if ('featured' in b) { sets.push('featured = ?'); args.push(b.featured ? 1 : 0); }
    if ('status' in b) {
      if (row.status === 'UPLOADING' || !['VISIBLE', 'HIDDEN'].includes(String(b.status))) return json({ error: 'validation', errors: { status: 'Trạng thái không hợp lệ' } }, 422);
      sets.push('status = ?'); args.push(b.status);
    }
    if (!sets.length) return json({ error: 'bad_request' }, 400);
    sets.push('updated_at = ?'); args.push(nowIso());
    await db.prepare(`UPDATE media_items SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
    const fresh = await db.prepare('SELECT * FROM media_items WHERE id = ?').bind(id).first<MediaRow>();
    return json({ ok: true, item: adminItem(fresh!) });
  }

  if (!im[2] && m === 'DELETE') {
    // Tài khoản nhân viên được tải lên và ẩn; chỉ quản trị viên được xóa hẳn (xóa cả file đã lưu)
    if (s.role !== 'admin' && !(row.status === 'UPLOADING' && row.created_by === s.user)) return json({ error: 'forbidden', message: 'Chỉ tài khoản quản trị được xóa.' }, 403);
    await deleteItem(env, id);
    return json({ ok: true, deleted: id, usage: await usage(env) });
  }
  return null;
}
