// Ghi nguồn traffic dạng allowlist, không chứa PII. Dùng chung client + Worker.
export interface RawAttribution {
  utm_source?: unknown; utm_medium?: unknown; utm_campaign?: unknown; utm_term?: unknown; utm_content?: unknown;
  referrer_host?: unknown; landing_path?: unknown; has_click_id?: unknown;
}
export interface Attribution {
  utm_source: string | null; utm_medium: string | null; utm_campaign: string | null;
  referrer_host: string | null; landing_path: string | null; acquisition_channel: string;
}
const PII = /@|\d{8,}|\+84|%40/i;
export function safeToken(v: unknown, max = 80): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().slice(0, max);
  if (!s || PII.test(s) || !/^[a-z0-9._\-+ ]+$/.test(s)) return null;
  return s;
}
export function safePath(v: unknown): string | null {
  if (typeof v !== 'string' || !v.startsWith('/') || v.length > 200) return null;
  const p = v.split('?')[0].split('#')[0];
  return /^\/[a-z0-9\-/]*$/.test(p) ? p : null;
}
const SEARCH = ['google.', 'bing.', 'coccoc.', 'yahoo.', 'duckduckgo.'];
const SOCIAL = ['facebook.', 'fb.', 'zalo.', 'tiktok.', 'youtube.', 'instagram.', 'linkedin.', 'messenger.'];
export function classifyChannel(a: { utm_source: string | null; utm_medium: string | null; referrer_host: string | null; has_click_id?: boolean }): string {
  const m = a.utm_medium ?? '';
  const s = a.utm_source ?? '';
  if (a.has_click_id || ['cpc', 'ppc', 'paid', 'paidsearch', 'paid_search'].includes(m)) return 'paid_search';
  if (['paid_social', 'paidsocial'].includes(m)) return 'paid_social';
  if (m === 'email') return 'email';
  if (['social', 'social_organic'].includes(m) || SOCIAL.some((x) => s.startsWith(x.replace('.', '')))) return 'social';
  if (m === 'referral' || m === 'partner') return 'referral';
  if (s && !m) return 'other_campaign';
  const r = a.referrer_host ?? '';
  if (!r) return 'direct_unknown';
  if (SEARCH.some((x) => r.includes(x))) return 'organic_search';
  if (SOCIAL.some((x) => r.includes(x))) return 'social';
  return 'referral';
}
export function sanitizeAttribution(raw: RawAttribution | undefined, ownHost?: string): Attribution {
  const r = raw ?? {};
  let ref = safeToken(r.referrer_host, 100);
  if (ref && ownHost && ref === ownHost.toLowerCase()) ref = null;
  const base = {
    utm_source: safeToken(r.utm_source), utm_medium: safeToken(r.utm_medium), utm_campaign: safeToken(r.utm_campaign, 120),
    referrer_host: ref, landing_path: safePath(r.landing_path),
  };
  return { ...base, acquisition_channel: classifyChannel({ ...base, has_click_id: r.has_click_id === true }) };
}
