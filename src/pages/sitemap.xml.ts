import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { abs, isRoutePublishable, routePath } from '../lib/site';

// Chỉ URL 200, indexable, đã duyệt. Bản nháp/DEMO không bao giờ vào sitemap.
export const GET: APIRoute = async () => {
  const services = (await getCollection('services')).filter((s) => s.data.publish_status === 'published');
  const routes = (await getCollection('routes')).filter((r) => isRoutePublishable(r.data));
  const posts = (await getCollection('posts')).filter((p) => p.data.publish_status === 'published');
  const paths = [
    '/', '/dich-vu/', '/tuyen-van-chuyen/', '/bang-gia/', '/yeu-cau-bao-gia/', '/gioi-thieu/', '/lien-he/', '/chinh-sach-bao-mat/', '/dieu-kien-dich-vu/', '/kinh-nghiem/', '/hinh-anh-video/', '/ctv/',
    ...services.map((s) => `/dich-vu/${s.data.slug}/`),
    ...routes.map((r) => routePath(r.data.origin_id, r.data.destination_id)),
    ...posts.map((p) => `/kinh-nghiem/${p.id}/`),
  ];
  const lastmod = (p: string) => {
    const r = routes.find((x) => routePath(x.data.origin_id, x.data.destination_id) === p);
    const post = posts.find((x) => `/kinh-nghiem/${x.id}/` === p);
    const d = r?.data.reviewed_at || post?.data.updated_at || post?.data.published_at;
    return d ? `<lastmod>${d}</lastmod>` : '';
  };
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${abs(p)}</loc>${lastmod(p)}</url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
