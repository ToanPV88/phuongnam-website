// Giọng thương hiệu: với khách hàng, công ty là đơn vị vận chuyển. Không nhắc mô hình điều phối/nhà xe đối tác trên site.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BANNED = /điều phối|nhà xe đối tác|xe đối tác|mạng lưới (nhà xe|đối tác)|môi giới|đầu mối điều phối/i;
const ROOTS = ['src/pages', 'src/components', 'src/content', 'src/layouts', 'src/lib/outreach.ts', 'src/data/photos.json', 'config/company.example.json', 'scripts/make-og.mjs'];

function files(p: string): string[] {
  if (statSync(p).isFile()) return [p];
  return readdirSync(p).flatMap((f) => files(join(p, f)));
}

describe('giọng thương hiệu trên site', () => {
  it('không có cụm từ lộ mô hình điều phối/nhà xe đối tác', () => {
    const hits: string[] = [];
    for (const f of ROOTS.flatMap(files).filter((f) => /\.(astro|json|md|ts|mjs)$/.test(f))) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        const m = line.match(BANNED);
        if (m) hits.push(`${f}:${i + 1}: ${m[0]}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
