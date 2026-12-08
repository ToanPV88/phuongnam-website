import type { Env } from './env';
import { nowIso } from './http';
import { CARGO_TYPES } from '../src/lib/quote-validation';

export interface NewLead {
  id: number; public_ref: string; cargo_type: string; acquisition_channel: string;
  pickup: string; dropoff: string; phone: string; contact_name?: string | null; pickup_date?: string | null; is_test: boolean;
}

async function record(env: Env, leadId: number, channel: string, status: string, error: string | null) {
  try {
    await env.DB.prepare('INSERT INTO notification_attempts (lead_id, channel, status, attempted_at, error_code) VALUES (?,?,?,?,?)')
      .bind(leadId, channel, status, nowIso(), error).run();
  } catch { /* không chặn */ }
}

async function send(env: Env, leadId: number, channel: string, fn: () => Promise<Response>) {
  let status = 'sent'; let error: string | null = null;
  try {
    const r = await fn();
    if (!r.ok) { status = 'failed'; error = 'http_' + r.status; }
  } catch { status = 'failed'; error = 'network'; }
  await record(env, leadId, channel, status, error);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Báo lead mới. Lỗi không làm mất lead; mỗi kênh ghi một dòng notification_attempts.
 * - Webhook chung: KHÔNG chứa dữ liệu cá nhân.
 * - Email (Resend) và Telegram: gửi về hộp thư/nhóm nội bộ của công ty, có số điện thoại để gọi lại ngay.
 */
export async function notifyNewLead(env: Env, lead: NewLead, origin = '') {
  const cargo = (CARGO_TYPES as Record<string, string>)[lead.cargo_type] || lead.cargo_type;
  const tag = lead.is_test ? '[TEST] ' : '';
  const admin = origin ? `${origin}/admin/` : '/admin/';
  const jobs: Promise<void>[] = [];

  if (env.NOTIFY_WEBHOOK_URL) {
    jobs.push(send(env, lead.id, 'webhook', () => fetch(env.NOTIFY_WEBHOOK_URL!, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `${tag}Lead mới ${lead.public_ref} · loại hàng: ${lead.cargo_type} · nguồn: ${lead.acquisition_channel}. Xem trong trang quản trị.` }),
    })));
  }

  const lines = [
    `Mã: ${lead.public_ref}`,
    `Tuyến: ${lead.pickup} → ${lead.dropoff}`,
    `Loại hàng: ${cargo}`,
    `SĐT: ${lead.phone}${lead.contact_name ? ` (${lead.contact_name})` : ''}`,
    ...(lead.pickup_date ? [`Ngày lấy: ${lead.pickup_date}`] : []),
    `Nguồn: ${lead.acquisition_channel}`,
    `Xem chi tiết: ${admin}`,
  ];

  if (env.RESEND_API_KEY && env.NOTIFY_EMAIL_TO) {
    const to = env.NOTIFY_EMAIL_TO.split(',').map((x) => x.trim()).filter(Boolean);
    jobs.push(send(env, lead.id, 'email', () => fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.NOTIFY_EMAIL_FROM || 'Website Phương Nam <onboarding@resend.dev>',
        to,
        subject: `${tag}Yêu cầu báo giá mới ${lead.public_ref}: ${lead.pickup} → ${lead.dropoff}`,
        text: lines.join('\n'),
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6"><h2 style="color:#0a2a57">${esc(tag)}Yêu cầu báo giá mới</h2>${lines.map((l) => `<div>${esc(l)}</div>`).join('')}<p><a href="tel:${esc(lead.phone)}" style="display:inline-block;background:#1d8139;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Gọi lại ${esc(lead.phone)}</a></p></div>`,
      }),
    })));
  }

  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    jobs.push(send(env, lead.id, 'telegram', () => fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: `${tag}🚚 Yêu cầu báo giá mới\n${lines.join('\n')}`, disable_web_page_preview: true }),
    })));
  }

  await Promise.all(jobs);
}

/** Báo tin chương trình cộng tác viên (đơn giới thiệu mới, CTV mới, nộp CCCD) qua Telegram nội bộ. Chưa có secret thì bỏ qua. */
export async function notifyCtv(env: Env, text: string, isTest: boolean) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: (isTest ? '[TEST] ' : '') + text, disable_web_page_preview: true }),
    });
  } catch { /* không chặn */ }
}
