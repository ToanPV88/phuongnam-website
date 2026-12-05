// GA4 tối giản: chỉ tải khi có ID và người dùng đồng ý. Không gửi PII.
import { captureAttribution } from './attribution-capture';

declare global { interface Window { dataLayer: unknown[]; gtag?: (...a: unknown[]) => void; pnTrack: (e: string, p?: Record<string, unknown>) => void } }
captureAttribution();

const id = document.querySelector<HTMLMetaElement>('meta[name="ga4-id"]')?.content;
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

window.pnTrack = (event, params = {}) => {
  if (ready && window.gtag) window.gtag('event', event, params);
  else queue.push([event, params]);
};

function consentBanner() {
  const box = document.createElement('div');
  box.className = 'consent'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Đồng ý thống kê truy cập');
  box.innerHTML = '<p>Chúng tôi dùng Google Analytics để thống kê lượt truy cập (không thu thập tên, số điện thoại). Bạn có đồng ý không? <a href="/chinh-sach-bao-mat/">Chi tiết</a></p><div class="actions"><button class="btn btn-primary" data-c="granted">Đồng ý</button><button class="btn btn-outline" data-c="denied">Không</button></div>';
  box.addEventListener('click', (e) => {
    const c = (e.target as HTMLElement).dataset?.c;
    if (!c) return;
    try { localStorage.setItem(CONSENT_KEY, c); } catch { /* */ }
    box.remove();
    if (c === 'granted') loadGa();
  });
  document.body.appendChild(box);
}

if (id) {
  let c: string | null = null;
  try { c = localStorage.getItem(CONSENT_KEY); } catch { /* */ }
  if (c === 'granted') loadGa();
  else if (c !== 'denied') consentBanner();
}

// Click gọi / Zalo: chỉ là chỉ số phụ, không phải lead.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest?.('a');
  if (!a) return;
  const href = a.getAttribute('href') || '';
  const loc = a.dataset.cta || 'inline';
  if (href.startsWith('tel:')) window.pnTrack('click_call', { cta_location: loc });
  else if (href.includes('zalo.me')) window.pnTrack('click_zalo', { cta_location: loc });
});

const route = document.querySelector<HTMLElement>('[data-route-view]');
if (route) window.pnTrack('route_view', { route_id: route.dataset.routeView });
