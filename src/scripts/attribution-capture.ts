// Ghi nhận nguồn truy cập ở trang đầu tiên của phiên (sessionStorage, không có PII).
const KEY = 'pn_attr';
export function captureAttribution() {
  try {
    if (sessionStorage.getItem(KEY)) return;
    const u = new URL(location.href);
    const p = u.searchParams;
    let ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* bỏ qua */ }
    const data = {
      utm_source: p.get('utm_source') || undefined, utm_medium: p.get('utm_medium') || undefined, utm_campaign: p.get('utm_campaign') || undefined,
      referrer_host: ref && ref !== location.hostname ? ref : undefined, landing_path: u.pathname,
      has_click_id: p.has('gclid') || p.has('gbraid') || p.has('wbraid') || p.has('fbclid') ? true : undefined,
    };
    sessionStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* storage bị chặn */ }
}
export function getAttribution(): Record<string, unknown> {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
