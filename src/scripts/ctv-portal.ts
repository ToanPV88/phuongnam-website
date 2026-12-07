// Trang tài khoản cộng tác viên (/ctv/tai-khoan/). Không dùng innerHTML với dữ liệu.
declare global { interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void; getResponse: (id?: string) => string | undefined } } }

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const vnd = (n: number) => (Number(n) || 0).toLocaleString('vi-VN') + 'đ';
const fmt = (iso: string) => (iso ? new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }) : '');
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

async function api(url: string, method = 'GET', body?: unknown) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let d: Record<string, unknown> = {};
  try { d = await r.json(); } catch { /* trống */ }
  return { r, d };
}

function setStatus(form: HTMLFormElement, kind: 'ok' | 'err' | '', text: string) {
  const s = form.querySelector<HTMLElement>('.form-status');
  if (!s) return;
  if (kind) s.dataset.kind = kind; else delete s.dataset.kind;
  s.textContent = text;
}
function showErrors(form: HTMLFormElement, d: Record<string, unknown>) {
  form.querySelectorAll<HTMLElement>('.field').forEach((f) => { delete f.dataset.invalid; const e = f.querySelector('.err'); if (e) e.textContent = ''; });
  const errors = (d.errors || {}) as Record<string, string>;
  let first: HTMLElement | null = null;
  for (const [k, msg] of Object.entries(errors)) {
    const input = form.querySelector<HTMLElement>(`[name="${k}"]`);
    const field = input?.closest<HTMLElement>('.field');
    if (field) { field.dataset.invalid = '1'; const e = field.querySelector('.err'); if (e) e.textContent = msg; first ||= input!; }
  }
  setStatus(form, 'err', Object.keys(errors).length ? 'Vui lòng kiểm tra lại các ô được đánh dấu.' + (errors._ ? ' ' + errors._ : '') : String(d.message || 'Có lỗi, vui lòng thử lại.'));
  first?.focus();
}
const formData = (form: HTMLFormElement) => {
  const o: Record<string, unknown> = {};
  for (const [k, v] of new FormData(form)) if (typeof v === 'string') o[k] = v;
  form.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c) => { o[c.name] = c.checked; });
  return o;
};
async function busy<T>(form: HTMLFormElement, fn: () => Promise<T>) {
  const b = form.querySelector<HTMLButtonElement>('button[type=submit]');
  if (b) b.disabled = true;
  try { return await fn(); } finally { if (b) b.disabled = false; }
}

// ---------- Turnstile cho form đăng ký ----------
let tsLoading: Promise<void> | null = null;
let widgetId: string | undefined;
function loadTurnstile(slot: HTMLElement) {
  if (tsLoading) return tsLoading;
  tsLoading = new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = () => res(); s.onerror = () => rej(new Error('turnstile'));
    document.head.appendChild(s);
  }).then(() => new Promise<void>((r) => { const t = setInterval(() => { if (window.turnstile) { clearInterval(t); r(); } }, 50); }))
    .then(() => { widgetId = window.turnstile!.render(slot, { sitekey: slot.dataset.sitekey, language: 'vi', appearance: 'interaction-only' }); });
  return tsLoading;
}

// ---------- Ảnh CCCD: thu nhỏ trên máy trước khi gửi ----------
function shrink(file: File, max = 1600): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => rej(new Error('img'));
    // Đọc thành data: URL (CSP của site cho phép img data:, không cho blob:)
    const fr = new FileReader();
    fr.onload = () => { img.src = String(fr.result); };
    fr.onerror = () => rej(new Error('read'));
    fr.readAsDataURL(file);
  });
}

type Me = {
  profile: { code: string; full_name: string; status: string; lock_reason: string | null };
  reputation: number; balances: { pending: number; available: number; processing: number; paid: number };
  limits: { today: number; per_day: number };
  referrals: { ref: string; customer_phone: string; customer_name: string | null; pickup: string; dropoff: string; cargo: string; status: string; status_label: string; cancel_label: string; cancel_note: string | null; reward_vnd: number | null; pending_vnd: number; released_vnd: number; created_at: string; updated_at: string }[];
  payouts: { period: string; gross_vnd: number; pit_vnd: number; net_vnd: number; status: string; paid_at: string | null }[];
  kyc: { full_name_on_id: string; cccd_last4: string; bank_name: string; bank_last4: string; account_holder: string; status: string; reject_note: string | null } | null;
  kyc_allowed: boolean; data_key_ready: boolean;
  program: { min_payout_vnd: number; pit_threshold_vnd: number; pit_rate: number; payout_note: string };
};
const STEPS = ['RECEIVED', 'QUOTED', 'DISPATCHED', 'COMPLETED'];

function renderRefs(me: Me) {
  const box = $('#c-refs');
  box.replaceChildren();
  if (!me.referrals.length) { box.append(el('p', 'muted', 'Chưa có đơn nào. Gửi đơn đầu tiên ở form bên cạnh.')); return; }
  for (const r of me.referrals) {
    const card = el('div', 'card ctv-ref');
    const head = el('div', 'ctv-ref-head');
    head.append(el('strong', '', r.ref), el('span', 'pill st-' + r.status, r.status_label));
    card.append(head, el('div', '', `${r.pickup} → ${r.dropoff} · ${r.cargo}`), el('div', 'muted', `Khách ${r.customer_name ? r.customer_name + ' · ' : ''}${r.customer_phone} · gửi ${fmt(r.created_at)}`));
    if (r.status !== 'CANCELLED' && r.status !== 'SPAM') {
      const ol = el('ol', 'ctv-steps');
      const cur = STEPS.indexOf(r.status);
      STEPS.forEach((_s, i) => ol.append(el('li', i <= cur ? 'done' : '', ['Đã nhận', 'Đã báo giá', 'Đã điều xe', 'Hoàn thành'][i])));
      card.append(ol);
    }
    if (r.status === 'CANCELLED') card.append(el('div', 'muted', 'Lý do: ' + (r.cancel_label || '') + (r.cancel_note ? ` · ${r.cancel_note}` : '')));
    if (r.status === 'SPAM') card.append(el('div', 'muted', 'Công ty đánh giá đơn này là đơn rác (khách không có nhu cầu hoặc không biết bạn).'));
    if (r.reward_vnd) card.append(el('div', '', `Thưởng: ${vnd(r.pending_vnd + r.released_vnd)}${r.pending_vnd ? ` (tạm tính ${vnd(r.pending_vnd)}, chờ khách trả cước)` : ''}`));
    box.append(card);
  }
}

function renderKyc(me: Me) {
  const st = $('#c-kyc-status');
  const form = $<HTMLFormElement>('#ctv-kyc');
  st.replaceChildren();
  const K = me.kyc;
  if (K) {
    const label = { SUBMITTED: 'Đang chờ công ty kiểm tra', VERIFIED: 'Đã xác minh', REJECTED: 'Chưa hợp lệ, vui lòng gửi lại' }[K.status] || K.status;
    st.append(el('p', K.status === 'REJECTED' ? 'warn' : 'notice', `${label}: ${K.full_name_on_id}, CCCD ••••${K.cccd_last4}, ${K.bank_name} ••••${K.bank_last4}.${K.reject_note ? ' Lý do: ' + K.reject_note : ''}`));
  }
  if (!me.kyc_allowed) {
    st.append(el('p', 'muted', 'Khi có khoản thưởng đầu tiên, bạn nộp CCCD và số tài khoản ở đây để nhận tiền. Chưa cần nộp lúc này.'));
    form.hidden = true;
  } else if (!me.data_key_ready) {
    st.append(el('p', 'muted', 'Mục nộp thông tin nhận tiền đang được công ty cài đặt. Vui lòng quay lại sau.'));
    form.hidden = true;
  } else {
    form.hidden = !!K && K.status !== 'REJECTED';
    if (K && !form.hidden) (form.querySelector('[name=full_name_on_id]') as HTMLInputElement).value ||= K.full_name_on_id;
    if (K && form.hidden) {
      const b = el('button', 'btn btn-outline', 'Cập nhật thông tin nhận tiền') as HTMLButtonElement;
      b.type = 'button'; b.onclick = () => { form.hidden = false; b.remove(); };
      st.append(b);
    }
  }
  const pays = $('#c-payouts');
  pays.replaceChildren();
  const p = me.program;
  const notes = [`Thuế thu nhập cá nhân: khấu trừ ${Math.round(p.pit_rate * 100)}% khi một lần chi từ ${vnd(p.pit_threshold_vnd)} trở lên.`];
  if (p.min_payout_vnd > 0) notes.unshift(`Chi trả khi tiền được rút từ ${vnd(p.min_payout_vnd)}.`);
  if (p.payout_note) notes.unshift(p.payout_note);
  $('#c-payout-note').textContent = notes.join(' ');
  if (me.payouts.length) {
    const t = el('table', 'simple') as HTMLTableElement;
    const h = t.createTHead().insertRow();
    for (const x of ['Kỳ', 'Tổng thưởng', 'Thuế TNCN', 'Thực nhận', 'Trạng thái']) h.append(el('th', '', x));
    const tb = t.createTBody();
    for (const x of me.payouts) { const tr = tb.insertRow(); for (const v of [x.period, vnd(x.gross_vnd), vnd(x.pit_vnd), vnd(x.net_vnd), x.status === 'PAID' ? 'Đã chuyển ' + fmt(x.paid_at || '') : 'Chờ chuyển khoản']) tr.insertCell().textContent = v; }
    pays.append(el('h3', '', 'Các kỳ thanh toán'), t);
  }
}

async function load() {
  const { r, d } = await api('/api/ctv/me');
  $('#ctv-loading').hidden = true;
  if (r.status === 401) { showAuth(); return; }
  if (!r.ok) { $('#ctv-loading').hidden = false; $('#ctv-loading').textContent = String(d.message || 'Hệ thống tạm thời gián đoạn, vui lòng thử lại sau.'); return; }
  const me = d as unknown as Me;
  $('#ctv-auth').hidden = true;
  $('#ctv-app').hidden = false;
  $('#ctv-title').textContent = 'Chào ' + me.profile.full_name;
  $('#c-name').textContent = me.profile.full_name;
  $('#c-code').textContent = me.profile.code;
  $('#c-rep').textContent = String(me.reputation);
  for (const k of ['pending', 'available', 'processing', 'paid'] as const) $('#b-' + k).textContent = vnd(me.balances[k]);
  const locked = me.profile.status !== 'ACTIVE';
  $('#c-locked').hidden = !locked;
  $('#c-locked').textContent = locked ? 'Tài khoản đang bị khóa, chưa gửi được đơn mới. ' + (me.profile.lock_reason || '') + ' Liên hệ công ty nếu cần.' : '';
  $<HTMLFormElement>('#ctv-ref').hidden = locked;
  $('#c-limit').textContent = `Hôm nay đã gửi ${me.limits.today}/${me.limits.per_day} đơn. Nói chuyện với khách trước khi gửi.`;
  renderRefs(me);
  renderKyc(me);
}

function showAuth() {
  $('#ctv-app').hidden = true;
  $('#ctv-auth').hidden = false;
  $('#ctv-title').textContent = 'Tài khoản cộng tác viên';
  if (location.hash === '#dang-ky') $<HTMLInputElement>('#r-name').focus();
}

// ---------- Sự kiện ----------
const reg = $<HTMLFormElement>('#dang-ky');
const slot = reg.querySelector<HTMLElement>('.cf-turnstile-slot');
reg.addEventListener('focusin', () => { if (slot) loadTurnstile(slot).catch(() => {}); }, { once: true });
reg.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(reg, async () => {
    setStatus(reg, '', 'Đang gửi…');
    let token = '';
    if (slot) { try { await loadTurnstile(slot); token = (widgetId !== undefined && window.turnstile?.getResponse(widgetId)) || ''; } catch { /* lỗi báo từ máy chủ */ } }
    const { r, d } = await api('/api/ctv/register', 'POST', { ...formData(reg), turnstile_token: token });
    if (slot && widgetId !== undefined) window.turnstile?.reset(widgetId);
    if (r.ok) { reg.reset(); history.replaceState(null, '', location.pathname); await load(); window.scrollTo(0, 0); return; }
    showErrors(reg, d);
  });
});
const login = $<HTMLFormElement>('#ctv-login');
login.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(login, async () => {
    const { r, d } = await api('/api/ctv/login', 'POST', formData(login));
    if (r.ok) { login.reset(); setStatus(login, '', ''); await load(); return; }
    setStatus(login, 'err', String(d.message || 'Không đăng nhập được.'));
  });
});
$('#c-logout').addEventListener('click', async () => { await api('/api/ctv/logout', 'POST', {}); showAuth(); });

const ref = $<HTMLFormElement>('#ctv-ref');
ref.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(ref, async () => {
    const { r, d } = await api('/api/ctv/referrals', 'POST', formData(ref));
    if (r.status === 401) { showAuth(); return; }
    if (r.ok) { ref.reset(); setStatus(ref, 'ok', `Đã gửi đơn ${d.ref}. Công ty sẽ gọi khách sớm nhất, bạn theo dõi trạng thái ở danh sách bên cạnh.`); await load(); return; }
    if (d.errors) showErrors(ref, d); else setStatus(ref, 'err', String(d.message || 'Không gửi được đơn.'));
  });
});

const kyc = $<HTMLFormElement>('#ctv-kyc');
kyc.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(kyc, async () => {
    const body = formData(kyc);
    for (const side of ['front', 'back']) {
      const f = kyc.querySelector<HTMLInputElement>(`[name=cccd_${side}]`)!.files?.[0];
      delete body['cccd_' + side];
      if (f) { try { body['cccd_' + side] = await shrink(f); } catch { showErrors(kyc, { errors: { ['cccd_' + side]: 'Không đọc được ảnh, hãy chụp lại' } }); return; } }
    }
    setStatus(kyc, '', 'Đang gửi…');
    const { r, d } = await api('/api/ctv/payout-info', 'PUT', body);
    if (r.ok) { kyc.reset(); setStatus(kyc, 'ok', 'Đã gửi. Công ty kiểm tra và xác nhận trước kỳ thanh toán.'); await load(); return; }
    if (d.errors) showErrors(kyc, d); else setStatus(kyc, 'err', String(d.message || 'Không gửi được.'));
  });
});

const pw = $<HTMLFormElement>('#ctv-pw');
pw.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(pw, async () => {
    const { r, d } = await api('/api/ctv/password', 'POST', formData(pw));
    if (r.ok) { pw.reset(); setStatus(pw, 'ok', 'Đã đổi mật khẩu.'); return; }
    if (d.errors) showErrors(pw, d); else setStatus(pw, 'err', 'Không đổi được mật khẩu, thử lại sau.');
  });
});
$('#c-close').addEventListener('click', async () => {
  if (prompt('Gõ NGHI để đóng tài khoản và xóa CCCD, số tài khoản') !== 'NGHI') return;
  const { r } = await api('/api/ctv/close', 'POST', { confirm: 'NGHI' });
  if (r.ok) showAuth();
});

load().catch(() => { $('#ctv-loading').textContent = 'Không tải được trang. Vui lòng thử lại.'; });
export {};
