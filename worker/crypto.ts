const enc = new TextEncoder();
export const b64url = (buf: ArrayBuffer | Uint8Array) => {
  const u = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000)); // chia khúc: ảnh lớn không tràn stack
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
export async function hmacSign(secret: string, data: string): Promise<string> {
  return b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data)));
}
export async function hmacVerify(secret: string, data: string, sig: string): Promise<boolean> {
  try {
    return await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(data));
  } catch {
    return false;
  }
}
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomRef(len = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return 'PN-' + [...bytes].map((b) => REF_ALPHABET[b % REF_ALPHABET.length]).join('');
}
/** pbkdf2$<iter>$<saltB64url>$<hashB64url> */
export async function pbkdf2Hash(password: string, iterations = 100_000, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${b64url(salt)}$${b64url(bits)}`;
}
export async function pbkdf2Verify(password: string, stored: string): Promise<boolean> {
  const [alg, iter, salt, hash] = stored.split('$');
  if (alg !== 'pbkdf2' || !iter || !salt || !hash) return false;
  const again = await pbkdf2Hash(password, Number(iter), fromB64url(salt));
  return timingSafeEqual(again, stored);
}
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- Mã hóa dữ liệu nhạy cảm (CCCD, số tài khoản, ảnh CCCD) bằng AES-GCM 256 ----------
const aesKeys = new Map<string, Promise<CryptoKey>>();
function aesKey(secret: string): Promise<CryptoKey> {
  let k = aesKeys.get(secret);
  if (!k) {
    k = crypto.subtle.digest('SHA-256', enc.encode('pn-ctv-data:' + secret))
      .then((d) => crypto.subtle.importKey('raw', d, 'AES-GCM', false, ['encrypt', 'decrypt']));
    aesKeys.set(secret, k);
  }
  return k;
}
/** Trả về "v1.<iv>.<ciphertext>" (base64url). */
export async function encryptBytes(secret: string, data: Uint8Array): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), data);
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}
export async function decryptBytes(secret: string, token: string): Promise<Uint8Array> {
  const [v, iv, ct] = token.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('bad_token');
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(secret), fromB64url(ct)));
}
export const encryptText = (secret: string, s: string) => encryptBytes(secret, enc.encode(s));
export const decryptText = async (secret: string, t: string) => new TextDecoder().decode(await decryptBytes(secret, t));
