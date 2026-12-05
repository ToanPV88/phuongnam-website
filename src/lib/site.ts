import { existsSync, readFileSync } from 'node:fs';
import { getCollection, type CollectionEntry } from 'astro:content';
import locations from '../data/locations.json';

export type SiteEnv = 'local' | 'staging' | 'production';
export const SITE_ENV = (process.env.SITE_ENV || 'local') as SiteEnv;
export const IS_PROD = SITE_ENV === 'production';
export const SHOW_DRAFTS = !IS_PROD && process.env.SHOW_DRAFTS === 'true';
export const INDEXABLE = IS_PROD; // staging/local luôn noindex
export const SITE_URL = (process.env.SITE_URL || 'http://localhost:8787').replace(/\/$/, '');
export const GA4_ID = process.env.PUBLIC_GA4_ID || '';
export const TURNSTILE_SITE_KEY = process.env.PUBLIC_TURNSTILE_SITE_KEY || '';
export const GSC_VERIFICATION = process.env.PUBLIC_GSC_VERIFICATION || '';

export interface Company {
  demo: boolean; brand: string; legalName: string; taxId: string; domain: string;
  phone: string; phoneDisplay: string; zalo: string; email: string; address: string;
  serviceArea: string; hours: string; responseTimeClaim: string;
  vatInvoice: boolean | null; contract: boolean | null; cargoInsurance: boolean | null;
  privacy: { version: string; approved: boolean; controller: string; retentionMonths: number | null; contactEmail: string };
  social: { facebook: string; zaloOA: string }; logo: string;
}

const file = existsSync('config/company.json') ? 'config/company.json' : 'config/company.example.json';
export const company: Company = JSON.parse(readFileSync(file, 'utf8'));
if (IS_PROD && company.demo) throw new Error('Production build không được dùng company demo');

export const telHref = company.phone ? `tel:${company.phone.replace(/[^\d+]/g, '')}` : '';
export const zaloHref = company.zalo ? `https://zalo.me/${company.zalo.replace(/[^\d]/g, '')}` : '';

export type Location = (typeof locations)[number];
export const locById = new Map(locations.map((l) => [l.stable_id, l]));
export const locName = (id: string) => locById.get(id)?.current_name ?? id;
export const locLabel = (id: string) => {
  const l = locById.get(id);
  if (!l) return id;
  const old = l.merged_from.filter((m) => m !== l.current_name && m !== 'TP. Hồ Chí Minh');
  return old.length ? `${l.current_name} (gồm ${old.join(', ')} cũ)` : l.current_name;
};

export function isRoutePublishable(r: CollectionEntry<'routes'>['data']) {
  return (
    r.publish_status === 'published' && r.service_confirmed && r.editorial_approved &&
    !!r.reviewed_at && !!r.reviewer && r.evidence.length > 0 && !r.demo
  );
}

export async function getVisibleRoutes() {
  const all = await getCollection('routes');
  return all.filter((r) => isRoutePublishable(r.data) || SHOW_DRAFTS);
}
export async function getVisibleServices() {
  const all = await getCollection('services');
  return all
    .filter((s) => s.data.publish_status === 'published' || SHOW_DRAFTS)
    .sort((a, b) => a.data.order - b.data.order);
}
export const routePath = (o: string, d: string) => `/tuyen-van-chuyen/${o}/${d}/`;
export const abs = (p: string) => SITE_URL + p;
