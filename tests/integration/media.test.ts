// Ảnh & video hoạt động thực tế: tải lên theo khúc, phát lại (Range), ẩn/hiện, sắp xếp, xóa, trang công khai.
import { describe, it, expect, afterAll } from 'vitest';
import { makeWorker, loginAs, ADMIN_PW, STAFF_PW } from './helpers';
import { youtubeId } from '../../worker/media';

const PAGE = `<!doctype html><html><head><meta name="robots" content="index,follow"></head><body><p id="media-count"></p><div id="media-grid"><p class="media-empty">Đang cập nhật</p></div></body></html>`;
const workers: Awaited<ReturnType<typeof makeWorker>>[] = [];
afterAll(async () => { for (const w of workers) await w.mf.dispose(); });
async function setup() {
  const w = await makeWorker({ assets: (req) => new URL(req.url).pathname === '/hinh-anh-video/' ? new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : new Response('nf', { status: 404 }) });
  workers.push(w);
  return w;
}
const bytes = (n: number, seed = 7) => { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = (i * seed + 3) & 255; return a; };

async function uploadImage(w: Awaited<ReturnType<typeof makeWorker>>, a: Awaited<ReturnType<typeof loginAs>>, caption = 'Xếp máy lên xe') {
  const full = bytes(2_000_000);
  const thumb = bytes(30_000, 3);
  const r = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'image', caption, place: 'TP.HCM → Hà Nội', taken_at: '2026-12-01', width: 1920, height: 1440, original_bytes: 6_000_000, parts: { full: { mime: 'image/webp', bytes: full.length }, thumb: { mime: 'image/webp', bytes: thumb.length } } }) });
  expect(r.status).toBe(201);
  const d = (await r.json()) as { id: number; chunk_size: number };
  const cs = d.chunk_size;
  for (const [name, b] of [['full', full], ['thumb', thumb]] as const) {
    for (let i = 0; i * cs < b.length; i++) {
      const p = await w.fetch(`/api/admin/media/${d.id}/chunk/${name}/${i}`, { method: 'PUT', headers: a.h({ 'Content-Type': 'application/octet-stream' }), body: b.slice(i * cs, (i + 1) * cs) });
      expect(p.status).toBe(200);
    }
  }
  return { id: d.id, full, thumb };
}

describe('ảnh & video hoạt động thực tế', () => {
  it('nhận đủ kiểu link YouTube', () => {
    for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ']) expect(youtubeId(u)).toBe('dQw4w9WgXcQ');
    for (const u of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'abc', 'https://youtube.com/watch?v=<script>']) expect(youtubeId(u)).toBeNull();
  });

  it('chưa đăng nhập không tải lên được; file thiếu khúc không được hiện', async () => {
    const w = await setup();
    expect((await w.fetch('/api/admin/media', { method: 'POST', body: '{}' })).status).toBe(401);
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const r = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'image', parts: { full: { mime: 'image/webp', bytes: 2000 }, thumb: { mime: 'image/webp', bytes: 500 } } }) });
    const { id } = (await r.json()) as { id: number };
    expect((await w.fetch(`/api/admin/media/${id}/complete`, { method: 'POST', headers: a.h(), body: '{}' })).status).toBe(409);
    // sai kích thước khúc
    expect((await w.fetch(`/api/admin/media/${id}/chunk/full/0`, { method: 'PUT', headers: a.h({ 'Content-Type': 'application/octet-stream' }), body: bytes(10) })).status).toBe(400);
    // định dạng không cho phép / quá lớn
    const bad = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'video', parts: { video: { mime: 'video/quicktime', bytes: 5000 }, poster: { mime: 'image/jpeg', bytes: 500 } } }) });
    expect(bad.status).toBe(422);
    const big = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'video', parts: { video: { mime: 'video/mp4', bytes: 150_000_000 }, poster: { mime: 'image/jpeg', bytes: 500 } } }) });
    expect(big.status).toBe(422);
    // đang tải dở → công khai không thấy
    expect((await w.fetch(`/media/${id}/full.webp`)).status).toBe(404);
    const pub = (await (await w.fetch('/api/media')).json()) as { items: unknown[] };
    expect(pub.items).toHaveLength(0);
  });

  it('tải ảnh theo khúc → hiện công khai, phát đúng byte, hỗ trợ Range', async () => {
    const w = await setup();
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const { id, full, thumb } = await uploadImage(w, a);
    const c = await w.fetch(`/api/admin/media/${id}/complete`, { method: 'POST', headers: a.h(), body: '{}' });
    expect(c.status).toBe(200);

    const pub = (await (await w.fetch('/api/media')).json()) as { items: { id: number; src: string; thumb: string; caption: string }[]; html: string };
    expect(pub.items).toHaveLength(1);
    expect(pub.items[0].caption).toBe('Xếp máy lên xe');
    expect(pub.html).toContain('media-item');

    const f = await w.fetch(pub.items[0].src);
    expect(f.status).toBe(200);
    expect(f.headers.get('content-type')).toBe('image/webp');
    expect(f.headers.get('cache-control')).toContain('public');
    expect(new Uint8Array(await f.arrayBuffer())).toEqual(full);
    const t = await w.fetch(pub.items[0].thumb);
    expect(new Uint8Array(await t.arrayBuffer())).toEqual(thumb);

    // Range qua ranh giới khúc (khúc 1,5 MB)
    const r = await w.fetch(`/media/${id}/full.webp`, { headers: { Range: 'bytes=1535990-1536009' } });
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe(`bytes 1535990-1536009/${full.length}`);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(full.slice(1535990, 1536010));
    const tail = await w.fetch(`/media/${id}/full.webp`, { headers: { Range: 'bytes=-100' } });
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(full.slice(-100));
    expect((await w.fetch(`/media/${id}/full.webp`, { headers: { Range: 'bytes=99999999-' } })).status).toBe(416);

    // Trang công khai được chèn sẵn ảnh, chữ được thoát ký tự
    await w.fetch(`/api/admin/media/${id}`, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ caption: 'Hàng <b>nặng</b> & "dễ vỡ"' }) });
    const page = await (await w.fetch('/hinh-anh-video/')).text();
    expect(page).toContain('class="media-item media-image"');
    expect(page).toContain('Hàng &lt;b&gt;nặng&lt;/b&gt; &amp; &quot;dễ vỡ&quot;');
    expect(page).not.toContain('media-empty');
    expect(page).toContain('1 ảnh và video');
  });

  it('ẩn thì công khai không thấy (quản trị vẫn xem được), sắp xếp, trang chủ, nhân viên không xóa được, quản trị xóa hẳn', async () => {
    const w = await setup();
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const one = await uploadImage(w, a, 'Ảnh 1');
    await w.fetch(`/api/admin/media/${one.id}/complete`, { method: 'POST', headers: a.h(), body: '{}' });
    const yt = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'youtube', youtube_url: 'https://youtu.be/dQw4w9WgXcQ', caption: 'Video bốc hàng' }) });
    expect(yt.status).toBe(201);
    const ytId = ((await yt.json()) as { id: number }).id;

    // mới nhất đứng đầu; đưa ảnh 1 lên trước
    let list = (await (await w.fetch('/api/admin/media', { headers: a.h() })).json()) as { items: { id: number }[]; usage: { used_bytes: number } };
    expect(list.items.map((x) => x.id)).toEqual([ytId, one.id]);
    expect(list.usage.used_bytes).toBe(2_030_000);
    await w.fetch(`/api/admin/media/${one.id}/move`, { method: 'POST', headers: a.h(), body: JSON.stringify({ dir: 'up' }) });
    list = (await (await w.fetch('/api/admin/media', { headers: a.h() })).json()) as typeof list;
    expect(list.items.map((x) => x.id)).toEqual([one.id, ytId]);

    // trang chủ: có mục đánh dấu thì chỉ lấy mục đó
    await w.fetch(`/api/admin/media/${ytId}`, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ featured: true }) });
    const home = (await (await w.fetch('/api/media?home=1')).json()) as { items: { id: number; youtube_id?: string }[] };
    expect(home.items.map((x) => x.id)).toEqual([ytId]);
    expect(home.items[0].youtube_id).toBe('dQw4w9WgXcQ');

    // ẩn
    await w.fetch(`/api/admin/media/${one.id}`, { method: 'PATCH', headers: a.h(), body: JSON.stringify({ status: 'HIDDEN' }) });
    expect((await w.fetch(`/media/${one.id}/full.webp`)).status).toBe(404);
    expect((await w.fetch(`/media/${one.id}/full.webp`, { headers: { Cookie: a.cookie } })).status).toBe(200);
    const pub = (await (await w.fetch('/api/media')).json()) as { items: { id: number }[] };
    expect(pub.items.map((x) => x.id)).toEqual([ytId]);

    // nhân viên không xóa được
    const s = await loginAs(w, 'staff', STAFF_PW);
    expect((await w.fetch(`/api/admin/media/${one.id}`, { method: 'DELETE', headers: s.h() })).status).toBe(403);
    // thiếu CSRF
    expect((await w.fetch(`/api/admin/media/${one.id}`, { method: 'DELETE', headers: { Cookie: a.cookie } })).status).toBe(403);

    const del = await w.fetch(`/api/admin/media/${one.id}`, { method: 'DELETE', headers: a.h() });
    expect(del.status).toBe(200);
    const chunks = await w.mediaDb!.prepare('SELECT COUNT(*) AS n FROM media_chunks WHERE item_id = ?').bind(one.id).first<{ n: number }>();
    expect(chunks?.n).toBe(0);
    expect((await w.fetch(`/media/${one.id}/full.webp`, { headers: { Cookie: a.cookie } })).status).toBe(404);
  });

  it('vượt hạn mức kho → báo rõ, không nhận', async () => {
    const w = await makeWorker({ vars: { MEDIA_QUOTA_MB: '10' } });
    workers.push(w);
    const a = await loginAs(w, 'admin', ADMIN_PW);
    const r = await w.fetch('/api/admin/media', { method: 'POST', headers: a.h(), body: JSON.stringify({ kind: 'video', parts: { video: { mime: 'video/mp4', bytes: 11_000_000 }, poster: { mime: 'image/jpeg', bytes: 500 } } }) });
    expect(r.status).toBe(413);
    expect(((await r.json()) as { message: string }).message).toContain('YouTube');
  });

  it('chưa gắn MEDIA_DB: trang công khai vẫn chạy, API trả danh sách rỗng', async () => {
    const w = await makeWorker({ noMedia: true, assets: () => new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }) });
    workers.push(w);
    expect((await w.fetch('/hinh-anh-video/')).status).toBe(200);
    expect(((await (await w.fetch('/api/media')).json()) as { items: unknown[] }).items).toEqual([]);
    expect((await w.fetch('/media/1/full.webp')).status).toBe(404);
  });
});
