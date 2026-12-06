// Chặn build production khi còn thiếu thông tin thật (spec §2, §11).
import { existsSync, readFileSync } from 'node:fs';

const env = process.env.SITE_ENV || 'local';
if (env !== 'production') process.exit(0);

const cfg = process.env.COMPANY_CONFIG || 'config/company.json';
const problems = [];
if (!existsSync(cfg)) problems.push(`Thiếu ${cfg} (đang dùng dữ liệu demo).`);
else {
  const c = JSON.parse(readFileSync(cfg, 'utf8'));
  if (c.demo !== false) problems.push('company.json vẫn đánh dấu demo.');
  for (const k of ['brand', 'legalName', 'domain', 'address', 'hours']) if (!c[k]) problems.push(`Thiếu ${k}.`);
  if (!c.phone && !c.zalo) problems.push('Cần ít nhất một kênh liên hệ thật (phone hoặc zalo).');
  if (!c.privacy?.approved) problems.push('Chính sách dữ liệu chưa được chủ doanh nghiệp duyệt (privacy.approved).');
  if (/DEMO|\[Chờ/i.test(JSON.stringify({ ...c, demo: undefined }))) problems.push('Còn chuỗi DEMO/[Chờ ...] trong company.json.');
}
if (!process.env.SITE_URL?.startsWith('https://')) problems.push('Thiếu SITE_URL https cho production.');
if (process.env.SHOW_DRAFTS === 'true') problems.push('SHOW_DRAFTS không được bật ở production.');

if (problems.length) {
  console.error('\n⛔ PRODUCTION GATE: chưa đủ điều kiện build production\n- ' + problems.join('\n- ') + '\nXem docs/INPUT_REQUIRED.md\n');
  process.exit(1);
}
console.log('✅ Production gate passed');
