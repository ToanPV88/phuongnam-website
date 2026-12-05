import type { Env } from './env';
import { nowIso } from './http';
/** Gửi thông báo lead mới qua webhook (không gửi PII). Lỗi không làm mất lead; luôn ghi notification_attempts. */
export async function notifyNewLead(env: Env, lead: { id: number; public_ref: string; cargo_type: string; acquisition_channel: string }) {
  if (!env.NOTIFY_WEBHOOK_URL) return;
  let status = 'sent';
  let error: string | null = null;
  try {
    const r = await fetch(env.NOTIFY_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `Lead mới ${lead.public_ref} · loại hàng: ${lead.cargo_type} · nguồn: ${lead.acquisition_channel}. Xem trong trang quản trị.`,
      }),
    });
    if (!r.ok) { status = 'failed'; error = 'http_' + r.status; }
  } catch {
    status = 'failed'; error = 'network';
  }
  try {
    await env.DB.prepare('INSERT INTO notification_attempts (lead_id, channel, status, attempted_at, error_code) VALUES (?,?,?,?,?)')
      .bind(lead.id, 'webhook', status, nowIso(), error).run();
  } catch { /* không chặn */ }
}
