// Chỉ dùng trong CI/local test: in ra ADMIN_USERS với mật khẩu từ CI_ADMIN_PASSWORD (mặc định cho e2e).
import { webcrypto as c } from 'node:crypto';
const pw = process.env.CI_ADMIN_PASSWORD || 'local-admin-pass';
const salt = c.getRandomValues(new Uint8Array(16));
const key = await c.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
const bits = await c.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 25000 }, key, 256);
const b = (x) => Buffer.from(x).toString('base64url');
console.log(JSON.stringify([{ u: 'admin', h: ['pbkdf2', 25000, b(salt), b(bits)].join('$'), role: 'admin' }]));
