// GA4 + Facebook Pixel + Zalo OA chat: chỉ tải khi có ID và người dùng đồng ý. Không gửi PII.
import { captureAttribution } from './attribution-capture';

declare global { interface Window { dataLayer: unknown[]; gtag?: (...a: unknown[]) => void; fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown; callMethod?: (...a: unknown[]) => void }; _fbq?: unknown; pnTrack: (e: string, p?: Record<string, unknown>) => void } }
captureAttribution();

const meta = (n: string) => document.querySelector<HTMLMetaElement>(`meta[name="${n}"]`)?.content || '';
const id = meta('ga4-id');
const pixelId = meta('fb-pixel-id');
const zaloOa = meta('zalo-oa-id');
let fbReady = false;
const queue: [string, Record<string, unknown>][] = [];
let ready = false;
const CONSENT_KEY = 'pn_consent';

function loadGa() {
  if (!id || ready) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  // Bỏ query string để tránh lọt dữ liệu cá nhân trong URL; giữ UTM qua campaign params.
  const u = new URL(location.href);
  const keep = new URLSearchParams();
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']) { const v = u.searchParams.get(k); if (v) keep.set(k, v); }
  window.gtag('config', id, { page_location: u.origin + u.pathname + (keep.toString() ? '?' + keep : ''), allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script');
  s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
  ready = true;
  for (const [e, p] of queue.splice(0)) window.gtag('event', e, p);
}

function loadPixel() {
  if (!pixelId || fbReady) return;
  // Mã chuẩn của Meta, viết lại gọn
  const f = function (...a: unknown[]) { f.callMethod ? f.callMethod(...a) : f.queue!.push(a); } as NonNullable<Window['fbq']>;
  f.queue = []; f.loaded = true; f.version = '2.0'; f.push = f;
  window.fbq = f; window._fbq = f;
  const s = document.createElement('script'); s.async = true; s.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(s);
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
  fbReady = true;
}

function loadZaloChat() {
  if (!zaloOa || document.querySelector('.zalo-chat-widget')) return;
  const d = document.createElement('div');
  d.className = 'zalo-chat-widget';
  d.dataset.oaid = zaloOa; d.dataset.welcomeMessage = 'Chào bạn! Bạn cần chở hàng tuyến nào?'; d.dataset.autopopup = '0'; d.dataset.width = '350'; d.dataset.height = '420';
  document.body.appendChild(d);
  const s = document.createElement('script'); s.async = true; s.src = 'https://sp.zalo.me/plugins/sdk.js';
  document.body.appendChild(s);
  document.documentElement.classList.add('has-zalo-chat');
}

function loadAll() { loadGa(); loadPixel(); loadZaloChat(); }

// Sự kiện GA4 → sự kiện chuẩn của Meta (không gửi dữ liệu cá nhân)
const FB_MAP: Record<string, string> = { generate_lead: 'Lead', click_call: 'Contact', click_zalo: 'Contact' };

window.pnTrack = (event, params = {}) => {
  if (ready && window.gtag) window.gtag('event', event, params);
  else queue.push([event, params]);
  const fb = FB_MAP[event];
  if (fb && fbReady && window.fbq) window.fbq('track', fb, { content_category: String(params.cta_location || params.cargo_type || event) });
};

function consentBanner() {
  const box = document.createElement('div');
  box.className = 'consent'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Đồng ý thống kê truy cập');
  box.innerHTML = '<p>Chúng tôi dùng công cụ thống kê (Google Analytics, Facebook) để biết khách tìm đến từ đâu, không thu thập tên hay số điện thoại. Bạn có đồng ý không? <a href="/chinh-sach-bao-mat/">Chi tiết</a></p><div class="actions"><button class="btn btn-primary" data-c="granted">Đồng ý</button><button class="btn btn-outline" data-c="denied">Không</button></div>';
  box.addEventListener('click', (e) => {
    const c = (e.target as HTMLElement).dataset?.c;
    if (!c) return;
    try { localStorage.setItem(CONSENT_KEY, c); } catch { /* */ }
    box.remove();
    if (c === 'granted') loadAll();
  });
  document.body.appendChild(box);
}

if (id || pixelId || zaloOa) {
  let c: string | null = null;
  try { c = localStorage.getItem(CONSENT_KEY); } catch { /* */ }
  if (c === 'granted') loadAll();
  else if (c !== 'denied') consentBanner();
}

// Click gọi / Zalo: chỉ là chỉ số phụ, không phải lead.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest?.('a');
  if (!a) return;
  const href = a.getAttribute('href') || '';
  const loc = a.dataset.cta || 'inline';
  const ev = href.startsWith('tel:') ? 'click_call' : href.includes('zalo.me') ? 'click_zalo' : '';
  if (!ev) return;
  window.pnTrack(ev, { cta_location: loc });
  // Đếm lượt bấm vào D1 (không cần GA4, không gửi dữ liệu cá nhân)
  try {
    const body = JSON.stringify({ e: ev, loc, path: location.pathname });
    if (!navigator.sendBeacon?.('/api/events', new Blob([body], { type: 'application/json' })))
      fetch('/api/events', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  } catch { /* bỏ qua */ }
});

const route = document.querySelector<HTMLElement>('[data-route-view]');
if (route) window.pnTrack('route_view', { route_id: route.dataset.routeView });
