// Tạo hash mật khẩu cho ADMIN_USERS: node scripts/hash-password.mjs <mật-khẩu>
// Workers Free giới hạn 10 ms CPU mỗi lượt, nên mặc định 25.000 vòng PBKDF2 (đổi bằng biến ITER).
// Production nên ưu tiên Cloudflare Access thay cho mật khẩu.
import { webcrypto as c } from 'node:crypto';
const pw = process.argv[2];
if (!pw || pw.length < 12) { console.error('Dùng: node scripts/hash-password.mjs <mật khẩu tối thiểu 12 ký tự>'); process.exit(1); }
const iter = Number(process.env.ITER) || 25000;
const salt = c.getRandomValues(new Uint8Array(16));
const key = await c.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
const bits = await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
const b = (x) => Buffer.from(x).toString('base64url');
console.log(['pbkdf2', iter, b(salt), b(bits)].join('$'));
