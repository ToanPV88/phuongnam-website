import { sha256Hex } from './crypto';
/** Đếm theo cửa sổ cố định trong D1. Trả về true nếu còn trong hạn mức. */
export async function rateLimit(db: D1Database, scope: string, ip: string, salt: string, limit: number, windowSec: number) {
  const key = scope + ':' + (await sha256Hex(salt + ':' + ip)).slice(0, 32);
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start < ?2 THEN 1 ELSE rate_limits.count + 1 END,
         window_start = CASE WHEN rate_limits.window_start < ?2 THEN ?2 ELSE rate_limits.window_start END
       RETURNING count`,
    )
    .bind(key, windowStart)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}
