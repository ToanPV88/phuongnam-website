// Tạo danh sách doanh nghiệp tiềm năng từ dữ liệu mở OpenStreetMap (© OpenStreetMap contributors, giấy phép ODbL).
// Chạy hàng tuần trong GitHub Actions (.github/workflows/prospects-weekly.yml):
//   osmium xuất điểm doanh nghiệp + ranh giới tỉnh → script này chấm điểm → file SQL nạp vào D1.
// Chỉ lấy doanh nghiệp có tên và ít nhất một kênh liên hệ công khai; bỏ công ty vận tải/giao nhận.
// Dùng: node build.mjs <pois.geojsonseq> <bounds.geojsonseq> <out.sql> <summary.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { cleanPhone, industryOf, provinceByName, scoreProspect } from '../../src/lib/prospecting';

type Pos = [number, number];
type Geom = { type: string; coordinates: unknown };
type Feature = { type: 'Feature'; geometry: Geom | null; properties: Record<string, string> };

export const MIN_SCORE = 40;
let NOW = new Date();
export const setNow = (d: Date) => { NOW = d; };

export function readSeq(text: string): Feature[] {
  return text.split('\n').map((l) => l.replace(/^\x1e/, '').trim()).filter(Boolean).map((l) => JSON.parse(l) as Feature);
}

function rings(g: Geom): Pos[][][] {
  if (g.type === 'Polygon') return [g.coordinates as Pos[][]];
  if (g.type === 'MultiPolygon') return g.coordinates as Pos[][][];
  return [];
}
export function centroid(g: Geom | null): Pos | null {
  if (!g) return null;
  if (g.type === 'Point') return g.coordinates as Pos;
  const outer = rings(g)[0]?.[0];
  if (!outer?.length) return null;
  let x = 0; let y = 0;
  for (const [a, b] of outer) { x += a; y += b; }
  return [x / outer.length, y / outer.length];
}
function inRing(p: Pos, ring: Pos[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface Province { id: string; polys: Pos[][][]; bbox: [number, number, number, number] }
export function provincesFrom(bounds: Feature[]): Province[] {
  const out: Province[] = [];
  for (const f of bounds) {
    if (!f.geometry || f.properties.admin_level !== '4') continue;
    const id = provinceByName(f.properties.name) || provinceByName(f.properties['name:vi']) || provinceByName(f.properties['name:en']);
    if (!id) continue;
    const polys = rings(f.geometry);
    let [x0, y0, x1, y1] = [180, 90, -180, -90];
    for (const poly of polys) for (const [x, y] of poly[0] || []) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    out.push({ id, polys, bbox: [x0, y0, x1, y1] });
  }
  return out;
}
export function provinceAt(p: Pos, provinces: Province[]): string | null {
  for (const pr of provinces) {
    const [x0, y0, x1, y1] = pr.bbox;
    if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
    for (const poly of pr.polys) if (inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h))) return pr.id;
  }
  return null;
}

export interface Row { source_ref: string; name: string; industry: string; province: string | null; address: string | null; phone: string | null; website: string | null; email: string | null; score: number; reasons: string }

export function toRows(pois: Feature[], provinces: Province[]): Row[] {
  const rows = new Map<string, Row>();
  for (const f of pois) {
    const t = f.properties;
    const name = (t['name:vi'] || t.name || '').trim();
    if (name.length < 3) continue;
    const industry = industryOf(name, t);
    if (!industry || industry === 'khac') continue;
    const phone = cleanPhone(t.phone || t['contact:phone'] || t['contact:mobile']);
    let website = (t.website || t['contact:website'] || t.url || '').trim() || null;
    if (website && !/^https?:\/\//.test(website)) website = 'https://' + website;
    if (website && !/^https?:\/\/[^\s/]+\.[^\s]+$/.test(website)) website = null;
    const em = (t.email || t['contact:email'] || '').trim();
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? em : null;
    if (!phone && !website && !email) continue;
    const c = centroid(f.geometry);
    const province = (c && provinceAt(c, provinces)) || provinceByName(t['addr:province'] || t['addr:city'] || t['is_in:province']);
    const address = [t['addr:housenumber'], t['addr:street'], t['addr:subdistrict'] || t['addr:ward'], t['addr:district'], t['addr:city'] || t['addr:province']].filter(Boolean).join(', ') || null;
    const sc = scoreProspect({ name, industry, province, phone, website, email, startDate: t.start_date || t['opening_date'] || null, mappedAt: t['@timestamp'] || null, osmVersion: t['@version'] ? Number(t['@version']) : null, now: NOW });
    if (sc.score < MIN_SCORE) continue;
    const ref = `osm:${t['@type'] || 'x'}/${t['@id'] || name}`;
    const row: Row = { source_ref: ref, name: name.slice(0, 200), industry, province, address: address?.slice(0, 300) ?? null, phone, website: website?.slice(0, 200) ?? null, email, score: sc.score, reasons: sc.reasons.join('; ') };
    // cùng tên + cùng SĐT ở hai đối tượng OSM (điểm và tòa nhà): giữ một
    const key = name.toLowerCase() + '|' + (phone || website || email);
    if (!rows.has(key) || rows.get(key)!.score < row.score) rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.score - a.score);
}

const q = (v: string | number | null) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/\u0000/g, '').replace(/'/g, "''")}'`);

export function toSql(rows: Row[], now: string): string {
  const out = [`INSERT INTO scan_runs (kind, started_at, finished_at, checked, found) VALUES ('prospects', ${q(now)}, ${q(now)}, ${rows.length}, (SELECT COUNT(*) FROM prospects));`];
  for (const r of rows) {
    out.push(`INSERT INTO prospects (source, source_ref, name, industry, province, address, phone, website, email, score, score_reasons, first_seen, last_seen, updated_at) VALUES ('osm', ${[r.source_ref, r.name, r.industry, r.province, r.address, r.phone, r.website, r.email, r.score, r.reasons, now, now, now].map(q).join(', ')}) ON CONFLICT(source, source_ref) DO UPDATE SET name = excluded.name, industry = excluded.industry, province = excluded.province, address = CASE WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL ELSE excluded.address END, phone = CASE WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL ELSE excluded.phone END, website = excluded.website, email = CASE WHEN prospects.status = 'DO_NOT_CONTACT' THEN NULL ELSE excluded.email END, score = excluded.score, score_reasons = excluded.score_reasons, last_seen = excluded.last_seen;`);
  }
  // số mới = tổng sau - tổng trước (ghi vào cột found của lần chạy này)
  out.push(`UPDATE scan_runs SET found = (SELECT COUNT(*) FROM prospects) - found WHERE id = (SELECT MAX(id) FROM scan_runs WHERE kind = 'prospects');`);
  return out.join('\n') + '\n';
}

if (process.argv[2] && process.argv[5]) {
  const [poisFile, boundsFile, outSql, outSummary] = process.argv.slice(2);
  const provinces = provincesFrom(readSeq(readFileSync(boundsFile, 'utf8')));
  const rows = toRows(readSeq(readFileSync(poisFile, 'utf8')), provinces);
  const now = new Date().toISOString();
  writeFileSync(outSql, toSql(rows, now));
  const byInd: Record<string, number> = {};
  for (const r of rows) byInd[r.industry] = (byInd[r.industry] || 0) + 1;
  writeFileSync(outSummary, JSON.stringify({ now, provinces: provinces.length, total: rows.length, byIndustry: byInd, top: rows.slice(0, 5).map((r) => ({ name: r.name, score: r.score, province: r.province })) }, null, 2));
  console.log(`Tỉnh nhận diện: ${provinces.length}; doanh nghiệp đạt điểm: ${rows.length}`);
}
