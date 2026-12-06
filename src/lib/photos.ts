// Kho ảnh thực tế: file trong src/assets/photos + khai báo trong src/data/photos.json.
// Chỉ ảnh có permission_confirmed=true mới được hiển thị. Thiếu file → build lỗi (không âm thầm bỏ qua).
import type { ImageMetadata } from 'astro';
import photos from '../data/photos.json';

export interface PhotoEntry {
  file: string; // tên file trong src/assets/photos
  slots: string[]; // ví dụ: "hero", "gallery", "about", "service:van-chuyen-may-moc", "route:ho-chi-minh__ha-noi"
  alt: string; // mô tả ngắn cho người khiếm thị & SEO
  caption?: string; // chú thích hiển thị (không nêu tên khách nếu chưa được phép)
  taken_at?: string; // YYYY-MM hoặc YYYY-MM-DD
  illustrative?: boolean; // ảnh minh họa (không phải ảnh chụp chuyến hàng thật): không hiện nhãn (chủ DN quyết định 05/12/2026) nhưng tiêu đề/mô tả không được gọi là "thực tế"
  permission_confirmed: boolean; // chủ doanh nghiệp xác nhận có quyền dùng & đã che thông tin nhạy cảm
}

const files = import.meta.glob<{ default: ImageMetadata }>('../assets/photos/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', { eager: true });
const byName = new Map(Object.entries(files).map(([path, mod]) => [path.split('/').pop()!, mod.default]));

const list = photos as PhotoEntry[];
for (const p of list) {
  if (!p.file || !Array.isArray(p.slots) || !p.slots.length) throw new Error(`photos.json: mục thiếu file/slots: ${JSON.stringify(p)}`);
  if (!byName.has(p.file)) throw new Error(`photos.json: không tìm thấy file src/assets/photos/${p.file}`);
  if (!p.alt || p.alt.length < 5) throw new Error(`photos.json: ${p.file} thiếu alt (mô tả ảnh)`);
}

export type Photo = PhotoEntry & { src: ImageMetadata };
export function photosFor(slot: string): Photo[] {
  return list.filter((p) => p.permission_confirmed && p.slots.includes(slot)).map((p) => ({ ...p, src: byName.get(p.file)! }));
}

/** Ảnh theo tên file (dùng cho ảnh bìa bài viết). Thiếu file → lỗi build. */
export function photoByFile(file: string): ImageMetadata {
  const m = byName.get(file);
  if (!m) throw new Error(`Không tìm thấy ảnh src/assets/photos/${file}`);
  return m;
}
