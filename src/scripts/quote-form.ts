import { validateQuote } from '../lib/quote-validation';
import { getAttribution } from './attribution-capture';

declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; getResponse: (id?: string) => string | undefined } } }

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
let tsLoading: Promise<void> | null = null;
function loadTurnstile(): Promise<void> {
  if (tsLoading) return tsLoading;
  tsLoading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('turnstile'));
    document.head.appendChild(s);
  });
  return tsLoading;
}

function setup(form: HTMLFormElement) {
  if (form.dataset.ready) return;
  form.dataset.ready = '1';
  form.dataset.idem = uuid();
  const status = form.querySelector<HTMLElement>('.form-status')!;
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const slot = form.querySelector<HTMLElement>('.cf-turnstile-slot');
  let widgetId: string | undefined;
  let started = false;
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  form.querySelector<HTMLInputElement>('input[name=pickup_date]')?.setAttribute('min', today);
  // Điền sẵn từ ?from=&to= (link từ quảng cáo/trang khác), chỉ khi ô đang trống.
  const qp = new URLSearchParams(location.search);
  // Khớp tên tỉnh (kể cả tên cũ ghi trong ngoặc); không khớp thì đưa vào ô địa chỉ chi tiết.
  const norm = (x: string) => x.normalize('NFC').toLowerCase().replace(/^(tp\.?|thành phố|tỉnh)\s*/, '').trim();
  for (const [param, name] of [['from', 'pickup'], ['to', 'dropoff']] as const) {
    const v = qp.get(param)?.slice(0, 150);
    const sel = form.querySelector<HTMLSelectElement>(`select[name=${name}]`);
    const detail = form.querySelector<HTMLInputElement>(`input[name=${name}_detail]`);
    if (!v || !sel || sel.value) continue;
    const opt = [...sel.options].find((o) => o.value && (norm(o.value) === norm(v) || norm(o.text).includes(norm(v))));
    if (opt) sel.value = opt.value;
    else if (detail && !detail.value) detail.value = v;
  }

  const start = async () => {
    if (started) return;
    started = true;
    window.pnTrack?.('quote_form_start', { form_id: form.id });
    if (slot && !widgetId) {
      try {
        await loadTurnstile();
        const wait = () => new Promise<void>((r) => { const t = setInterval(() => { if (window.turnstile) { clearInterval(t); r(); } }, 50); });
        await wait();
        widgetId = window.turnstile!.render(slot, { sitekey: slot.dataset.sitekey, language: 'vi', appearance: 'interaction-only' });
      } catch { /* hiển thị lỗi khi gửi */ }
    }
  };
  form.addEventListener('focusin', start, { once: false });

  const showErrors = (errors: Record<string, string>) => {
    form.querySelectorAll<HTMLElement>('.field').forEach((f) => { f.removeAttribute('data-invalid'); const e = f.querySelector('.err'); if (e) e.textContent = ''; });
    let first: HTMLElement | null = null;
    for (const [name, msg] of Object.entries(errors)) {
      const input = form.querySelector<HTMLElement>(`[name="${name}"]`);
      const field = input?.closest<HTMLElement>('.field');
      if (!field || !input) continue;
      field.setAttribute('data-invalid', '');
      input.setAttribute('aria-invalid', 'true');
      const e = field.querySelector('.err'); if (e) e.textContent = msg;
      if (!first) first = input;
      const det = field.closest('details'); if (det) (det as HTMLDetailsElement).open = true;
    }
    first?.focus();
  };
  const say = (kind: 'ok' | 'err', html: string) => { status.dataset.kind = kind; status.innerHTML = html; };
  const hotline = status.dataset.hotline ? ` hoặc gọi <strong>${status.dataset.hotline}</strong>` : '';

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await start();
    const data = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    const { ok, errors } = validateQuote(data);
    if (!ok) { showErrors(errors); say('err', 'Vui lòng kiểm tra các ô được đánh dấu.'); window.pnTrack?.('quote_form_error', { error_type: 'client_validation' }); return; }
    showErrors({});
    let token = '';
    if (slot) {
      token = (widgetId !== undefined && window.turnstile?.getResponse(widgetId)) || '';
      if (!token) { say('err', 'Đang xác minh chống spam, vui lòng đợi vài giây rồi bấm gửi lại.'); return; }
    }
    btn.disabled = true; btn.textContent = 'Đang gửi...';
    status.removeAttribute('data-kind');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const r = await fetch('/api/quotes', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': form.dataset.idem! },
        body: JSON.stringify({ ...data, turnstile_token: token, attribution: getAttribution() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 201 || r.status === 200) {
        const ref = String(d.ref || '');
        if (r.status === 201) {
          const k = 'pn_lead_' + ref;
          try { if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); window.pnTrack?.('generate_lead', { form_id: form.id, cargo_type: data.cargo_type, load_type: data.load_type || 'chua-ro' }); } } catch { /* */ }
        }
        form.innerHTML = `<div class="success-box" role="status"><h2>Đã nhận yêu cầu của bạn</h2><p>Mã yêu cầu</p><p class="ref">${ref.replace(/[^A-Z0-9-]/g, '')}</p><p>Nhân viên sẽ liên hệ lại qua số điện thoại bạn cung cấp để xác nhận chi tiết và báo giá. Đây chưa phải xác nhận đặt xe.</p><a class="btn btn-outline" href="/">Về trang chủ</a></div>`;
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (r.status === 422) { showErrors(d.errors || {}); say('err', 'Vui lòng kiểm tra các ô được đánh dấu.'); window.pnTrack?.('quote_form_error', { error_type: 'server_validation' }); }
      else if (r.status === 409) { form.dataset.idem = uuid(); say('err', 'Nội dung đã thay đổi so với lần gửi trước. Vui lòng bấm gửi lại.'); }
      else if (r.status === 429) { say('err', 'Bạn đã gửi nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút' + hotline + '.'); window.pnTrack?.('quote_form_error', { error_type: 'rate_limited' }); }
      else if (r.status === 403) { say('err', 'Xác minh chống spam chưa thành công. Vui lòng thử lại.'); window.pnTrack?.('quote_form_error', { error_type: 'captcha' }); }
      else { say('err', 'Hệ thống chưa lưu được yêu cầu. Vui lòng thử lại' + hotline + '.'); window.pnTrack?.('quote_form_error', { error_type: 'server_' + r.status }); }
      if (widgetId !== undefined) window.turnstile?.reset(widgetId);
    } catch {
      // Mất mạng/timeout: giữ nguyên mã chống trùng để gửi lại an toàn.
      say('err', 'Kết nối bị gián đoạn, chưa chắc yêu cầu đã được gửi. Bấm "Gửi" lần nữa (hệ thống không tạo trùng)' + hotline + '.');
      window.pnTrack?.('quote_form_error', { error_type: 'network' });
    } finally {
      clearTimeout(timer);
      if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Gửi yêu cầu báo giá'; }
    }
  });
}
document.querySelectorAll<HTMLFormElement>('form[data-quote-form]').forEach(setup);
