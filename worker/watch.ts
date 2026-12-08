// Quét tin "cần xe" từ nguồn công khai dạng RSS/Atom (ví dụ Google Alerts → "Gửi tới: Nguồn cấp RSS").
// Chạy theo Cron Trigger của Worker (xem wrangler.jsonc) hoặc nút "Quét ngay" trong trang quản trị.
// Không đăng nhập, không vượt rào, không đọc Facebook/Zalo (xem docs/TIM-KHACH.md).
import type { Env } from './env';
import { nowIso } from './http';
import { scorePost } from '../src/lib/prospecting';

export interface FeedItem { title: string; url: string; snippet: string; published: string | null }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decode(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
      return ENT[e.toLowerCase()] ?? m;
    });
}
const strip = (s: string) => decode(decode(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (block: string, name: string) => block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1] ?? '';

/** Google Alerts bọc link: https://www.google.com/url?...&url=<link thật>&... */
export function realUrl(u: string): string {
  try {
    const x = new URL(decode(u).trim());
    if (/(^|\.)google\.[a-z.]+$/.test(x.hostname) && x.pathname === '/url') return x.searchParams.get('url') || x.searchParams.get('q') || x.toString();
    return x.toString();
  } catch { return ''; }
}

export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<(entry|item)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.slice(0, 50).map((b) => {
    const href = b.match(/<link[^>]*href="([^"]+)"/i)?.[1] || tag(b, 'link');
    return {
      title: strip(tag(b, 'title')).slice(0, 300),
      url: realUrl(href),
      snippet: strip(tag(b, 'content') || tag(b, 'description') || tag(b, 'summary')).slice(0, 600),
      published: (tag(b, 'published') || tag(b, 'updated') || tag(b, 'pubDate')).trim() || null,
    };
  }).filter((i) => i.url && /^https?:/.test(i.url));
}

async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Loại bỏ tham số theo dõi để cùng một bài không bị lưu hai lần. */
export function canonicalUrl(u: string) {
  try { const x = new URL(u); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref|__)/.test(k)) x.searchParams.delete(k); return x.toString(); } catch { return u; }
}

export async function telegram(env: Env, text: string) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    return r.ok;
  } catch { return false; }
}

const MIN_KEEP = 40; // điểm tối thiểu để lưu tin
const MAX_REJECTS = 300; // số tin bị loại lưu lại mỗi lần quét (để xem lại)
const MAX_SOURCES = 20; // giới hạn gói miễn phí: 50 yêu cầu ra ngoài mỗi lần chạy

/** Lý do bộ lọc loại một tin (null = giữ). */
export function rejectReason(sc: ReturnType<typeof scorePost>): string | null {
  if (sc.need && sc.score >= MIN_KEEP) return null;
  if (sc.offer) return 'Giống quảng cáo của bên vận tải khác';
  if (!sc.need) return 'Không có ý cần xe (bài báo, trang web…)';
  return 'Điểm thấp';
}

export async function runPostScan(env: Env, origin = '') {
  const started = nowIso();
  const run = await env.DB.prepare("INSERT INTO scan_runs (kind, started_at) VALUES ('posts', ?) RETURNING id").bind(started).first<{ id: number }>();
  let checked = 0; let found = 0; const alerts: { title: string; url: string; route: string | null; score: number }[] = [];
  let error: string | null = null; let rejected = 0;
  try {
    const sources = await env.DB.prepare('SELECT id, url FROM watch_sources WHERE enabled = 1 ORDER BY id LIMIT ?').bind(MAX_SOURCES).all<{ id: number; url: string }>();
    const results = await Promise.all(sources.results.map(async (s) => {
      try {
        const r = await fetch(s.url, { headers: { 'User-Agent': 'PhuongNamLeadWatch/1.0 (+RSS reader)', Accept: 'application/rss+xml, application/atom+xml, text/xml' }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) return { s, items: [] as FeedItem[], status: 'http_' + r.status };
        return { s, items: parseFeed(await r.text()), status: 'ok' };
      } catch { return { s, items: [] as FeedItem[], status: 'network' }; }
    }));
    const now = nowIso();
    const stmts: D1PreparedStatement[] = [];
    const candidates: { srcId: number; item: FeedItem; url: string; hash: string; sc: ReturnType<typeof scorePost> }[] = [];
    for (const { s, items, status } of results) {
      stmts.push(env.DB.prepare('UPDATE watch_sources SET last_checked_at = ?, last_status = ? WHERE id = ?').bind(now, status + ' · ' + items.length + ' tin', s.id));
      for (const item of items) {
        checked++;
        const sc = scorePost(item.title + '. ' + item.snippet);
        const url = canonicalUrl(item.url);
        const hash = await sha(url);
        const why = rejectReason(sc);
        if (why) {
          if (++rejected > MAX_REJECTS) continue;
          // lưu lại để chủ DN xem nguồn trả về gì (14 ngày); trùng thì bỏ qua
          stmts.push(env.DB.prepare('INSERT OR IGNORE INTO watch_rejects (source_id, url, url_hash, title, snippet, published_at, found_at, score, route, reason) VALUES (?,?,?,?,?,?,?,?,?,?)')
            .bind(s.id, url, hash, item.title, item.snippet, item.published, now, sc.score, sc.route, why));
          continue;
        }
        candidates.push({ srcId: s.id, item, url, hash, sc });
      }
    }
    // bỏ tin đã có
    const existing = new Set<string>();
    for (let i = 0; i < candidates.length; i += 50) {
      const part = candidates.slice(i, i + 50).map((c) => c.hash);
      const r = await env.DB.prepare(`SELECT url_hash FROM watch_posts WHERE url_hash IN (${part.map(() => '?').join(',')})`).bind(...part).all<{ url_hash: string }>();
      for (const x of r.results) existing.add(x.url_hash);
    }
    for (const c of candidates) {
      if (existing.has(c.hash)) continue;
      existing.add(c.hash);
      found++;
      if (c.sc.alert) alerts.push({ title: c.item.title, url: c.url, route: c.sc.route, score: c.sc.score });
      stmts.push(env.DB.prepare('INSERT INTO watch_posts (source_id, url, url_hash, title, snippet, published_at, found_at, score, route, reasons, alerted) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .bind(c.srcId, c.url, c.hash, c.item.title, c.item.snippet, c.item.published, now, c.sc.score, c.sc.route, c.sc.reasons.join('; '), c.sc.alert ? 1 : 0));
    }
    // giữ dữ liệu tối thiểu: xóa tin quá 60 ngày
    stmts.push(env.DB.prepare('DELETE FROM watch_posts WHERE found_at < ?').bind(new Date(Date.now() - 60 * 86400_000).toISOString()));
    stmts.push(env.DB.prepare('DELETE FROM watch_rejects WHERE found_at < ?').bind(new Date(Date.now() - 14 * 86400_000).toISOString()));
    if (stmts.length) await env.DB.batch(stmts);
    if (alerts.length) {
      const admin = origin ? `${origin}/admin/` : 'trang quản trị → Tin cần xe';
      const lines = alerts.slice(0, 8).map((a, i) => `${i + 1}. [${a.score}] ${a.route ?? ''}\n${a.title}\n${a.url}`);
      await telegram(env, `📣 ${alerts.length} tin cần xe đúng tuyến\n\n${lines.join('\n\n')}${alerts.length > 8 ? `\n\n…và ${alerts.length - 8} tin khác` : ''}\n\nTin trả lời soạn sẵn: ${admin}`);
    }
  } catch (e) {
    error = String((e as Error)?.message || e).slice(0, 200);
  }
  await env.DB.prepare('UPDATE scan_runs SET finished_at = ?, checked = ?, found = ?, alerted = ?, error = ? WHERE id = ?')
    .bind(nowIso(), checked, found, alerts.length, error, run!.id).run();
  return { checked, found, alerted: alerts.length, rejected, error };
}
