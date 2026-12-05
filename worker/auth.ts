import type { Env } from './env';
import { b64url, fromB64url, hmacSign, hmacVerify, pbkdf2Verify } from './crypto';
import { rateLimit } from './ratelimit';

export interface Session { user: string; role: 'admin' | 'staff'; csrf: string; via: 'access' | 'password' }
const COOKIE = 'pn_admin';
const SESSION_TTL = 8 * 3600;

export const authMode = (env: Env): 'access' | 'password' | 'disabled' =>
  env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD ? 'access' : env.ADMIN_USERS && env.SESSION_SECRET && env.SESSION_SECRET.length >= 32 ? 'password' : 'disabled';

function parseCookies(h: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (h || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

// ---------- Cloudflare Access JWT (RS256) ----------
let jwksCache: { at: number; keys: JsonWebKey[] } | null = null;
async function accessKeys(team: string): Promise<JsonWebKey[]> {
  if (jwksCache && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  const data = (await r.json()) as { keys: JsonWebKey[] };
  jwksCache = { at: Date.now(), keys: data.keys };
  return data.keys;
}
export async function verifyAccessJwt(token: string, env: Env): Promise<{ email: string } | null> {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64url(h)));
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(p)));
    if (header.alg !== 'RS256') return null;
    const team = env.ACCESS_TEAM_DOMAIN!.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const now = Math.floor(Date.now() / 1000);
    if (!aud.includes(env.ACCESS_AUD) || payload.iss !== `https://${team}` || !(payload.exp > now) || (payload.nbf && payload.nbf > now + 60)) return null;
    const jwk = (await accessKeys(team)).find((k) => (k as { kid?: string }).kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(s), new TextEncoder().encode(`${h}.${p}`));
    return ok && typeof payload.email === 'string' ? { email: payload.email.toLowerCase() } : null;
  } catch {
    return null;
  }
}

// ---------- Session ----------
export async function getSession(req: Request, env: Env): Promise<Session | null> {
  const mode = authMode(env);
  if (mode === 'access') {
    const tok = req.headers.get('cf-access-jwt-assertion');
    if (!tok) return null;
    const v = await verifyAccessJwt(tok, env);
    if (!v) return null;
    const admins = (env.ACCESS_ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
    const secret = env.SESSION_SECRET || env.ACCESS_AUD!;
    return { user: v.email, role: admins.includes(v.email) ? 'admin' : 'staff', csrf: await hmacSign(secret, 'csrf:' + v.email), via: 'access' };
  }
  if (mode !== 'password') return null;
  const raw = parseCookies(req.headers.get('cookie'))[COOKIE];
  if (!raw) return null;
  const [data, sig] = raw.split('.');
  if (!data || !sig || !(await hmacVerify(env.SESSION_SECRET!, data, sig))) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(data))) as { u: string; r: 'admin' | 'staff'; exp: number };
    if (!(p.exp > Math.floor(Date.now() / 1000))) return null;
    // Người dùng bị xóa khỏi ADMIN_USERS sẽ mất quyền ngay.
    const users = JSON.parse(env.ADMIN_USERS!) as { u: string; role: string }[];
    const u = users.find((x) => x.u === p.u);
    if (!u) return null;
    return { user: p.u, role: u.role === 'admin' ? 'admin' : 'staff', csrf: await hmacSign(env.SESSION_SECRET!, 'csrf:' + data), via: 'password' };
  } catch {
    return null;
  }
}

export async function login(req: Request, env: Env): Promise<{ ok: true; cookie: string } | { ok: false; status: number }> {
  if (authMode(env) !== 'password') return { ok: false, status: 503 };
  const ip = req.headers.get('cf-connecting-ip') || '0.0.0.0';
  if (!(await rateLimit(env.DB, 'login', ip, env.RATE_LIMIT_SALT || 'pn', 10, 900))) return { ok: false, status: 429 };
  const form = await req.formData().catch(() => null);
  const u = String(form?.get('u') || '').slice(0, 64);
  const p = String(form?.get('p') || '').slice(0, 256);
  let users: { u: string; h: string; role: string }[] = [];
  try { users = JSON.parse(env.ADMIN_USERS!); } catch { return { ok: false, status: 503 }; }
  const found = users.find((x) => x.u === u);
  const valid = found ? await pbkdf2Verify(p, found.h) : await pbkdf2Verify(p, 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAA'); // cân bằng thời gian
  if (!found || !valid) return { ok: false, status: 401 };
  const payload = { u: found.u, r: found.role === 'admin' ? 'admin' : 'staff', exp: Math.floor(Date.now() / 1000) + SESSION_TTL, n: b64url(crypto.getRandomValues(new Uint8Array(8))) };
  const data = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(env.SESSION_SECRET!, data);
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return { ok: true, cookie: `${COOKIE}=${data}.${sig}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL}${secure}` };
}
export const logoutCookie = `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;

/** Kiểm tra CSRF cho thao tác ghi: Origin cùng host + header X-CSRF-Token khớp phiên. */
export function checkCsrf(req: Request, s: Session): boolean {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(req.url).host) return false;
  const t = req.headers.get('x-csrf-token') || '';
  return t.length > 0 && t === s.csrf;
}
