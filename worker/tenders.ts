// Quét gói thầu vận chuyển từ mục "Thông báo mời thầu" của Báo Đấu thầu (https://baodauthau.vn/thong-bao-moi-thau/).
// Trang công khai, HTML tĩnh. Muasamcong chặn đọc tự động (reCAPTCHA) nên KHÔNG quét muasamcong.
// - Tôn trọng robots.txt (đọc lại mỗi ngày); User-Agent ghi rõ là bot.
// - Chạy 7:00–21:00 giờ VN; mỗi lần cách nhau ngẫu nhiên 30, 45 hoặc 60 phút (cron 15 phút/lần + thời điểm kế tiếp lưu trong D1).
// - Mỗi lần đọc trang danh sách + tối đa MAX_ARTICLES bài mới (giới hạn gói miễn phí: 50 yêu cầu ra ngoài).
import type { Env } from './env';
import { nowIso } from './http';
import { decode, telegram } from './watch';

export const BASE = 'https://baodauthau.vn';
export const LIST_PATH = '/thong-bao-moi-thau/';
export const UA = 'PhuongNamTenderWatch/1.0 (bot doc thong bao moi thau cong khai; lien he: Vantaiphuongnam227@gmail.com)';
const MAX_ARTICLES = 12;
/** Phải trùng với lịch thứ 2 trong wrangler.jsonc */
export const TENDER_CRON = '*/15 0-14 * * *';

/** Từ khóa gói thầu liên quan. So khớp trên chữ CÓ DẤU, theo ranh giới từ:
 *  bỏ dấu sẽ khớp nhầm ("vẫn tái diễn" → "van tai"). */
const W = (k: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${k})(?![\\p{L}\\p{N}])`, 'u');
const KEYWORDS: [RegExp, string][] = [
  [W('vận chuyển'), 'vận chuyển'], [W('vận tải'), 'vận tải'], [W('thuê xe'), 'thuê xe'], [W('xe tải'), 'xe tải'],
  [W('chuyên chở'), 'chuyên chở'], [W('giao nhận'), 'giao nhận'], [W('bốc xếp'), 'bốc xếp'], [W('logistics?'), 'logistics'],
  [W('phân phối hàng'), 'phân phối hàng'],
];
// Loại trừ: vận chuyển hành khách, đưa đón, vé máy bay… (không phải chở hàng)
const EXCLUDE = W('hành khách|đưa đón|vé máy bay|xe khách|xe buýt|xe cứu thương|thuê xe con|xe (?:4|7|16|29|45) chỗ');
/** chữ thường, dựng sẵn dấu (NFC), gộp khoảng trắng */
const low = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
/** Chỉ lấy bài là thông báo mời thầu / mời chào giá / tìm nhà thầu (theo đường dẫn),
 *  bỏ tin tức ở cột bên (Điểm nhấn, Đọc báo in…). */
export const NOTICE_SLUG = /(?:^|-)(?:thong-bao-moi|moi-thau|moi-chao|moi-bao-gia|tim-kiem-nha-thau|moi-quan-tam|moi-tham-gia)/;

const text = (html: string) => decode(html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export interface ListItem { postId: string; url: string; title: string }

/** Lấy các bài trong trang danh sách: link dạng /...-post12345.html */
export function parseList(html: string): ListItem[] {
  const out = new Map<string, ListItem>();
  const re = /<a\b[^>]*href="((?:https?:\/\/(?:www\.)?baodauthau\.vn)?\/[^"#?]*-post(\d+)\.html)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (let m; (m = re.exec(html));) {
    const [, href, id, inner] = m;
    const titleAttr = m[0].match(/title="([^"]+)"/)?.[1];
    const t = text(inner) || decode(titleAttr || '');
    const url = href.startsWith('http') ? href.replace('://www.', '://') : BASE + href;
    const prev = out.get(id);
    if (!prev || (t.length > prev.title.length)) out.set(id, { postId: id, url, title: t.slice(0, 300) });
  }
  return [...out.values()].filter((x) => x.title.length > 5 && NOTICE_SLUG.test(x.url.replace(/^.*\//, '')));
}

export interface Article { matched: boolean; keywords: string[]; snippet: string; deadline: string | null; published: string | null; title: string | null }

export function matchTender(s: string): { matched: boolean; keywords: string[] } {
  const b = low(s);
  const keywords = KEYWORDS.filter(([re]) => re.test(b)).map(([, k]) => k);
  return { matched: keywords.length > 0 && !EXCLUDE.test(b), keywords };
}

export function parseArticle(html: string): Article {
  const title = decode(html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]+>/g, '') || '').trim() || null;
  const published = html.match(/<meta[^>]+(?:property|name)="article:published_time"[^>]+content="([^"]+)"/i)?.[1]
    || html.match(/\b(\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2})\b/)?.[1] || null;
  // Chỉ lấy phần thân bài nếu nhận ra được, tránh dính chữ của mục "tin liên quan"
  const bodyHtml = html.match(/<article[\s\S]*?<\/article>/i)?.[0] || html.match(/<div[^>]+class="[^"]*(?:detail|content|article)[^"]*"[\s\S]*$/i)?.[0] || html;
  const body = text(bodyHtml).slice(0, 20000);
  const { matched, keywords } = matchTender((title || '') + ' ' + body);
  let snippet = '';
  if (matched) {
    const b = body.toLowerCase();
    const i = Math.max(0, ['vận chuyển', 'vận tải', 'thuê xe', 'xe tải', 'chuyên chở', 'giao nhận', 'bốc xếp', 'logistics', 'phân phối hàng'].map((k) => b.indexOf(k)).filter((x) => x >= 0).sort((a, c) => a - c)[0] ?? 0);
    snippet = body.slice(Math.max(0, i - 160), i + 340).trim();
  }
  const dl = body.match(/(?:đóng thầu|hạn (?:chót )?nộp(?: hồ sơ)?)\s*:?\s*([^.;]{0,60}?\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1]?.trim() || null;
  return { matched, keywords, snippet: snippet.slice(0, 600), deadline: dl, published, title };
}

/** robots.txt đơn giản: các dòng Disallow trong nhóm User-agent: * (hoặc tên bot). */
export function robotsAllows(robots: string, path: string, agent = 'phuongnamtenderwatch'): boolean {
  const groups: { agents: string[]; dis: string[]; allow: string[] }[] = [];
  let cur: { agents: string[]; dis: string[]; allow: string[] } | null = null; let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase(); const v = m[2].trim();
    if (k === 'user-agent') { if (!cur || !lastWasAgent) { cur = { agents: [], dis: [], allow: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!cur) continue;
    if (k === 'disallow' && v) cur.dis.push(v);
    if (k === 'allow' && v) cur.allow.push(v);
  }
  const g = groups.find((x) => x.agents.some((a) => a !== '*' && agent.includes(a))) || groups.find((x) => x.agents.includes('*'));
  if (!g) return true;
  const hit = (rules: string[]) => Math.max(-1, ...rules.filter((r) => { const p = r.replace(/\$$/, ''); const rx = new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')); return rx.test(path); }).map((r) => r.length));
  const d = hit(g.dis); const a = hit(g.allow);
  return d < 0 || a >= d;
}

async function getState(env: Env, key: string) { return (await env.DB.prepare('SELECT value FROM scan_state WHERE key = ?').bind(key).first<{ value: string }>())?.value ?? null; }
async function setState(env: Env, key: string, value: string) { await env.DB.prepare('INSERT INTO scan_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run(); }

/** Giờ VN (0–23, phút) của một thời điểm. */
export function vnClock(d: Date) { const v = new Date(d.getTime() + 7 * 3600_000); return { h: v.getUTCHours(), m: v.getUTCMinutes(), day: v.toISOString().slice(0, 10) }; }
export const inWindow = (d: Date) => { const { h, m } = vnClock(d); return h >= 7 && (h < 21 || (h === 21 && m === 0)); };
/** Khoảng chờ ngẫu nhiên 30, 45 hoặc 60 phút (cron kiểm 15 phút/lần); trừ 1 phút để lượt kế tiếp không bị trễ thêm một nhịp. */
export const nextDelayMs = (rnd = Math.random()) => (30 + 15 * Math.min(2, Math.floor(rnd * 3))) * 60_000 - 60_000;

/** Gọi từ cron 15 phút/lần: chỉ quét khi trong khung 7–21h và đã tới thời điểm kế tiếp. */
export async function tenderTick(env: Env, now = new Date(), origin = '') {
  if (!inWindow(now)) return { skipped: 'ngoài giờ 7h–21h' };
  const next = await getState(env, 'tenders_next_at');
  if (next && Date.parse(next) > now.getTime()) return { skipped: 'chưa tới lượt, lượt kế tiếp ' + next };
  const r = await runTenderScan(env, origin);
  await setState(env, 'tenders_next_at', new Date(now.getTime() + nextDelayMs()).toISOString());
  return r;
}

export async function runTenderScan(env: Env, origin = '') {
  const started = nowIso();
  const run = await env.DB.prepare("INSERT INTO scan_runs (kind, started_at) VALUES ('tenders', ?) RETURNING id").bind(started).first<{ id: number }>();
  let checked = 0; let found = 0; let error: string | null = null;
  const alerts: { title: string; url: string; deadline: string | null }[] = [];
  try {
    // robots.txt: đọc lại tối đa 1 lần/ngày
    const today = vnClock(new Date()).day;
    let robots = await getState(env, 'baodauthau_robots');
    if (!robots || !robots.startsWith(today + '\n')) {
      const r = await fetch(BASE + '/robots.txt', { headers: { 'User-Agent': UA } });
      const body = r.ok ? await r.text() : r.status >= 500 ? null : '';
      if (body === null) throw new Error('robots_' + r.status);
      robots = today + '\n' + body.slice(0, 20000);
      await setState(env, 'baodauthau_robots', robots);
    }
    const rules = robots.slice(robots.indexOf('\n') + 1);
    if (!robotsAllows(rules, LIST_PATH)) throw new Error('robots.txt không cho phép đọc mục Thông báo mời thầu');

    const lr = await fetch(BASE + LIST_PATH, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
    if (!lr.ok) throw new Error('list_http_' + lr.status);
    const items = parseList(await lr.text());
    checked = items.length;
    if (!items.length) throw new Error('không đọc được danh sách (có thể trang đổi giao diện)');
    const ids = items.map((i) => i.postId);
    const seen = new Set((await env.DB.prepare(`SELECT post_id FROM tenders WHERE post_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ post_id: string }>()).results.map((x) => x.post_id));
    const fresh = items.filter((i) => !seen.has(i.postId) && robotsAllows(rules, new URL(i.url).pathname)).slice(0, MAX_ARTICLES);
    const now = nowIso();
    const stmts: D1PreparedStatement[] = [];
    for (const it of fresh) {
      let a: Article;
      try {
        const r = await fetch(it.url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) continue; // thử lại lần sau
        a = parseArticle(await r.text());
      } catch { continue; }
      const title = a.title || it.title;
      if (a.matched) { found++; alerts.push({ title, url: it.url, deadline: a.deadline }); }
      stmts.push(env.DB.prepare('INSERT INTO tenders (post_id, url, title, published_at, deadline, matched, keywords, snippet, found_at, alerted) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(post_id) DO NOTHING')
        .bind(it.postId, it.url, title, a.published, a.deadline, a.matched ? 1 : 0, a.keywords.join(', ') || null, a.snippet || null, now, a.matched ? 1 : 0));
    }
    // giữ 180 ngày
    stmts.push(env.DB.prepare('DELETE FROM tenders WHERE found_at < ?').bind(new Date(Date.now() - 180 * 86400_000).toISOString()));
    await env.DB.batch(stmts);
    if (alerts.length) {
      const admin = origin ? `${origin}/admin/` : 'trang quản trị';
      await telegram(env, `📑 ${alerts.length} gói thầu vận chuyển mới (Báo Đấu thầu)\n\n${alerts.map((a, i) => `${i + 1}. ${a.title}${a.deadline ? `\nĐóng thầu: ${a.deadline}` : ''}\n${a.url}`).join('\n\n')}\n\nXem: ${admin} → Gói thầu`);
    }
  } catch (e) { error = String((e as Error)?.message || e).slice(0, 200); }
  await env.DB.prepare('UPDATE scan_runs SET finished_at = ?, checked = ?, found = ?, alerted = ?, error = ? WHERE id = ?').bind(nowIso(), checked, found, alerts.length, error, run!.id).run();
  return { checked, found, error };
}
