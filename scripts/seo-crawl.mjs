// Crawl site đang chạy (mặc định http://127.0.0.1:8787): status, title, description, H1, canonical, robots, link nội bộ, sitemap.
// Dùng: node scripts/seo-crawl.mjs [baseUrl]   (EXPECT_INDEX=1 để bắt lỗi noindex trong sitemap ở production)
const base = (process.argv[2] || 'http://127.0.0.1:8787').replace(/\/$/, '');
const seen = new Map();
const queue = ['/'];
const problems = [];
const titles = new Map();
const pick = (html, re) => (html.match(re) || [])[1];
while (queue.length) {
  const path = queue.shift();
  if (seen.has(path)) continue;
  const res = await fetch(base + path, { redirect: 'manual' });
  seen.set(path, res.status);
  if (res.status >= 300 && res.status < 400) { problems.push(`${path}: redirect ${res.status} → ${res.headers.get('location')} (link nội bộ nên trỏ thẳng URL cuối)`); continue; }
  if (res.status !== 200) { problems.push(`${path}: HTTP ${res.status}`); continue; }
  if (!(res.headers.get('content-type') || '').includes('text/html')) continue;
  const html = await res.text();
  const title = pick(html, /<title>([^<]*)<\/title>/);
  const desc = pick(html, /<meta name="description" content="([^"]*)"/);
  const canon = pick(html, /<link rel="canonical" href="([^"]*)"/);
  const robots = pick(html, /<meta name="robots" content="([^"]*)"/);
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (!title || title.length > 70) problems.push(`${path}: title ${title ? 'dài ' + title.length : 'thiếu'}`);
  if (!desc || desc.length < 50 || desc.length > 165) problems.push(`${path}: description ${desc ? desc.length + ' ký tự' : 'thiếu'}`);
  if (h1 !== 1) problems.push(`${path}: ${h1} thẻ H1`);
  if (!canon || !canon.endsWith(path)) problems.push(`${path}: canonical ${canon}`);
  if (titles.has(title)) problems.push(`${path}: trùng title với ${titles.get(title)}`); else titles.set(title, path);
  console.log(`${res.status} ${robots?.startsWith('noindex') ? 'noindex' : 'index  '} ${path}  — ${title}`);
  for (const m of html.matchAll(/href="(\/[^"#?]*)"/g)) {
    const href = m[1];
    if (/\.(css|js|svg|png|ico|xml|txt)$/.test(href) || href.startsWith('/_astro') || href.startsWith('/admin')) continue;
    if (!seen.has(href) && !queue.includes(href)) queue.push(href);
  }
}
const sm = await (await fetch(base + '/sitemap.xml')).text();
for (const loc of sm.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const p = new URL(loc[1]).pathname;
  const r = await fetch(base + p, { redirect: 'manual' });
  const html = r.status === 200 ? await r.text() : '';
  if (r.status !== 200) problems.push(`sitemap: ${p} → ${r.status}`);
  if (process.env.EXPECT_INDEX === '1' && /name="robots" content="noindex/.test(html)) problems.push(`sitemap: ${p} đang noindex`);
  if (/class="warn">Trang nháp/.test(html)) problems.push(`sitemap: ${p} là trang nháp/DEMO`);
}
console.log(`\n${seen.size} URL đã crawl. ${problems.length} vấn đề.`);
problems.forEach((p) => console.log(' - ' + p));
process.exit(problems.length ? 1 : 0);
