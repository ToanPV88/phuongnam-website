import { existsSync, readFileSync } from 'node:fs';
import { getCollection, type CollectionEntry } from 'astro:content';
import locations from '../data/locations.json';
import regions from '../data/regions.json';

export type SiteEnv = 'local' | 'staging' | 'production';
export const SITE_ENV = (process.env.SITE_ENV || 'local') as SiteEnv;
export const IS_PROD = SITE_ENV === 'production';
export const SHOW_DRAFTS = !IS_PROD && process.env.SHOW_DRAFTS === 'true';
export const INDEXABLE = IS_PROD; // staging/local luôn noindex
export const SITE_URL = (process.env.SITE_URL || 'http://localhost:8787').replace(/\/$/, '');
export const GA4_ID = process.env.PUBLIC_GA4_ID || '';
export const TURNSTILE_SITE_KEY = process.env.PUBLIC_TURNSTILE_SITE_KEY || '';
export const FB_PIXEL_ID = (process.env.PUBLIC_FB_PIXEL_ID || '').replace(/\D/g, '');
export const ZALO_OA_ID = (process.env.PUBLIC_ZALO_OA_ID || '').replace(/\D/g, '');
export const GSC_VERIFICATION = process.env.PUBLIC_GSC_VERIFICATION || '';

export interface Company {
  demo: boolean; brand: string; legalName: string; taxId: string; domain: string;
  phone: string; phoneDisplay: string; phone2?: string; phone2Display?: string; zalo: string; email: string; address: string;
  geo?: { lat: number; lng: number } | null;
  serviceArea: string; hours: string; responseTimeClaim: string;
  vatInvoice: boolean | null; contract: boolean | null; cargoInsurance: boolean | null;
  privacy: { version: string; approved: boolean; controller: string; retentionMonths: number | null; contactEmail: string };
  social: { facebook: string; zaloOA: string }; logo: string;
}

const file = existsSync('config/company.json') ? 'config/company.json' : 'config/company.example.json';
export const company: Company = JSON.parse(readFileSync(file, 'utf8'));
if (IS_PROD && company.demo) throw new Error('Production build không được dùng company demo');

export const telHref = company.phone ? `tel:${company.phone.replace(/[^\d+]/g, '')}` : '';
export const tel2Href = company.phone2 ? `tel:${company.phone2.replace(/[^\d+]/g, '')}` : '';
const hasGeo = !!company.geo && Number.isFinite(company.geo.lat) && Number.isFinite(company.geo.lng);
const ll = hasGeo ? `${company.geo!.lat},${company.geo!.lng}` : '';
// Google Maps không cần API key: iframe nhúng + link chỉ đường (mở app Google Maps trên điện thoại)
export const mapEmbedSrc = hasGeo ? `https://www.google.com/maps?q=${ll}&z=16&hl=vi&output=embed` : '';
export const mapDirectionsHref = hasGeo ? `https://www.google.com/maps/dir/?api=1&destination=${ll}` : '';
export const mapViewHref = hasGeo ? `https://www.google.com/maps/search/?api=1&query=${ll}` : '';
export const zaloHref = company.zalo ? `https://zalo.me/${company.zalo.replace(/[^\d]/g, '')}` : '';

export type Location = (typeof locations)[number];
export type Region = (typeof regions)[number];
export const regionById = new Map(regions.map((r) => [r.stable_id, r]));
// Khu vực được coi như một "địa điểm" trong trang tuyến (merged_from rỗng)
type LocLike = { stable_id: string; current_name: string; region: string; merged_from: string[]; aliases: string[] };
const locEntries: [string, LocLike][] = [
  ...locations.map((l): [string, LocLike] => [l.stable_id, { stable_id: l.stable_id, current_name: l.current_name, region: l.region, merged_from: [...l.merged_from], aliases: [...l.aliases] }]),
  ...regions.map((r): [string, LocLike] => [r.stable_id, { stable_id: r.stable_id, current_name: r.current_name, region: r.region, merged_from: [], aliases: [...r.aliases] }]),
];
export const locById = new Map<string, LocLike>(locEntries);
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
