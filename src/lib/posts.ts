import { getCollection } from 'astro:content';
import { SHOW_DRAFTS } from './site';
export async function getVisiblePosts() {
  const all = await getCollection('posts');
  return all
    .filter((p) => p.data.publish_status === 'published' || SHOW_DRAFTS)
    .sort((a, b) => b.data.published_at.localeCompare(a.data.published_at) || a.data.title.localeCompare(b.data.title));
}
export const postPath = (id: string) => `/kinh-nghiem/${id}/`;
export const fmtDate = (d: string) => d.split('-').reverse().join('/');
