import type { Env } from './env';
export type TurnstileResult = { ok: true; skipped?: boolean } | { ok: false; reason: 'missing' | 'invalid' | 'not_configured' | 'unavailable' };
export async function verifyTurnstile(env: Env, token: unknown, ip: string, idem: string): Promise<TurnstileResult> {
  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.ENVIRONMENT === 'local' && env.ALLOW_NO_TURNSTILE === 'true') return { ok: true, skipped: true };
    return { ok: false, reason: 'not_configured' };
  }
  if (typeof token !== 'string' || !token || token.length > 2048) return { ok: false, reason: 'missing' };
  try {
    const body = new FormData();
    body.append('secret', env.TURNSTILE_SECRET_KEY);
    body.append('response', token);
    if (ip) body.append('remoteip', ip);
    body.append('idempotency_key', idem);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    if (!r.ok) return { ok: false, reason: 'unavailable' };
    const data = (await r.json()) as { success?: boolean };
    return data.success ? { ok: true } : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
