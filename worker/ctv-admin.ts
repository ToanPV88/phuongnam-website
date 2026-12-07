// Quản trị chương trình cộng tác viên: /api/admin/ctv/*
// Nhân viên (staff): xem và đổi trạng thái đơn giới thiệu. Chủ DN (admin): tiền thưởng, mức thưởng, CCCD, thanh toán, khóa CTV.
import type { Env } from './env';
import type { Session } from './auth';
import { json, nowIso, readJson } from './http';
import { decryptBytes, decryptText, pbkdf2Hash } from './crypto';
import { toXlsx } from './xlsx';
import { balances, ctvAudit, getSettings, maybeAutoLock, outcomeCounts } from './ctv';
import { CANCEL_REASONS, CTV_DEFAULTS, NEEDED_WHEN, REFERRAL_STATUSES, VEHICLE_HINTS, normalizeTaxId, pitFor, reputation } from '../src/lib/ctv';
import { normalizeVnPhone } from '../src/lib/quote-validation';

const forbidden = () => json({ error: 'forbidden', message: 'Chỉ tài khoản admin (chủ doanh nghiệp) làm được việc này.' }, 403);
const int = (v: unknown) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[.,\s]/g, '')); return Number.isInteger(n) ? n : NaN; };
const vnTime = (iso: unknown) => typeof iso === 'string' ? new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : '';

export async function handleCtvAdminApi(req: Request, env: Env, s: Session, path: string): Promise<Response | null> {
  const u = new URL(req.url);
  const m = req.method;
  const isAdmin = s.role === 'admin';
  const now = nowIso();
  const sub = path.slice('/api/admin/ctv/'.length);
  let mm: RegExpMatchArray | null;

  if (sub === 'meta' && m === 'GET') {
    const tiers = await env.DB.prepare('SELECT id, vehicle_label, route_label, amount_vnd, active FROM ctv_reward_tiers ORDER BY sort, id').all();
    return json({ statuses: REFERRAL_STATUSES, cancel_reasons: CANCEL_REASONS, needed_when: NEEDED_WHEN, vehicle_hints: VEHICLE_HINTS, tiers: tiers.results, settings: await getSettings(env.DB), data_key_ready: !!env.CTV_DATA_KEY });
  }

  // ---------- Đơn giới thiệu ----------
  if (sub === 'referrals' && m === 'GET') {
    const where: string[] = []; const args: unknown[] = [];
    const st = u.searchParams.get('status');
    if (st === 'OPEN') where.push(`r.status IN ('RECEIVED','QUOTED','DISPATCHED')`);
    else if (st && st in REFERRAL_STATUSES) { where.push('r.status = ?'); args.push(st); }
    const aff = Number(u.searchParams.get('affiliate_id'));
    if (aff > 0) { where.push('r.affiliate_id = ?'); args.push(aff); }
    const q = (u.searchParams.get('q') || '').trim().slice(0, 60);
    if (q) {
      const like = '%' + q.replace(/[\\%_]/g, (x) => '\\' + x) + '%';
      const digits = q.replace(/\D/g, '');
      where.push(`(r.ref LIKE ? ESCAPE '\\' OR r.pickup LIKE ? ESCAPE '\\' OR r.dropoff LIKE ? ESCAPE '\\' OR a.full_name LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\'${digits.length >= 4 ? ' OR r.customer_phone LIKE ?' : ''})`);
      args.push(like, like, like, like, like);
      if (digits.length >= 4) args.push('%' + digits.replace(/^0/, '') + '%');
    }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const page = Math.max(1, Number(u.searchParams.get('page')) || 1);
    const [total, rows] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS n FROM ctv_referrals r JOIN ctv_affiliates a ON a.id = r.affiliate_id ${w}`).bind(...args).first<{ n: number }>(),
      env.DB.prepare(`SELECT r.id, r.ref, r.customer_phone, r.customer_name, r.pickup, r.dropoff, r.cargo, r.needed_when, r.status, r.cancel_reason, r.reward_vnd, r.is_test, r.created_at,
          a.id AS affiliate_id, a.code AS affiliate_code, a.full_name AS affiliate_name
        FROM ctv_referrals r JOIN ctv_affiliates a ON a.id = r.affiliate_id ${w} ORDER BY r.id DESC LIMIT 50 OFFSET ?`).bind(...args, (page - 1) * 50).all(),
    ]);
    return json({ total: total?.n ?? 0, page, page_size: 50, items: rows.results });
  }

  if ((mm = sub.match(/^referrals\/(\d{1,10})$/))) {
    const id = Number(mm[1]);
    const r = await env.DB.prepare('SELECT * FROM ctv_referrals WHERE id = ?').bind(id).first<Record<string, unknown> & { affiliate_id: number; status: string; completed_at: string | null }>();
    if (!r) return json({ error: 'not_found' }, 404);
    if (m === 'GET') {
      const [a, h, e] = await Promise.all([
        env.DB.prepare('SELECT id, code, full_name, phone, zalo, status FROM ctv_affiliates WHERE id = ?').bind(r.affiliate_id).first(),
        env.DB.prepare('SELECT old_status, new_status, note, changed_by, created_at FROM ctv_referral_history WHERE referral_id = ? ORDER BY id').bind(id).all(),
        env.DB.prepare('SELECT id, kind, amount_vnd, status, note, payout_id, created_at, available_at FROM ctv_earnings WHERE referral_id = ? ORDER BY id').bind(id).all(),
      ]);
      const c = await outcomeCounts(env.DB, r.affiliate_id);
      return json({ referral: r, affiliate: { ...a, reputation: reputation(c), counts: c }, history: h.results, earnings: e.results });
    }
    if (m === 'PATCH') {
      const body = await readJson(req);
      if (!body) return json({ error: 'bad_request' }, 400);
      const errors: Record<string, string> = {};
      const sets: string[] = []; const args: unknown[] = [];
      const stmts: D1PreparedStatement[] = [];
      const next = body.status === undefined ? r.status : String(body.status);
      if (!(next in REFERRAL_STATUSES)) errors.status = 'Trạng thái không hợp lệ';
      let note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
      if (next === 'CANCELLED' && next !== r.status) {
        const reason = String(body.cancel_reason || '');
        if (!(reason in CANCEL_REASONS)) errors.cancel_reason = 'Chọn lý do hủy (CTV sẽ thấy lý do này)';
        else { sets.push('cancel_reason = ?', 'cancel_note = ?'); args.push(reason, note || null); }
      }
      if (body.trip_value_vnd !== undefined && body.trip_value_vnd !== '') {
        const v = int(body.trip_value_vnd);
        if (!(v >= 0)) errors.trip_value_vnd = 'Giá trị chuyến không hợp lệ'; else { sets.push('trip_value_vnd = ?'); args.push(v); }
      }
      if (next === 'COMPLETED' && r.status !== 'COMPLETED') {
        if (!isAdmin) return forbidden();
        let reward = int(body.reward_vnd);
        let tierId: number | null = null;
        if (body.tier_id) {
          const t = await env.DB.prepare('SELECT id, amount_vnd FROM ctv_reward_tiers WHERE id = ?').bind(Number(body.tier_id)).first<{ id: number; amount_vnd: number }>();
          if (!t) errors.tier_id = 'Mức thưởng không tồn tại';
          else { tierId = t.id; if (!(reward > 0)) reward = t.amount_vnd; }
        }
        if (!(reward > 0) || reward > 100_000_000) errors.reward_vnd = 'Chọn mức thưởng hoặc nhập số tiền thưởng cho chuyến này';
        if (!Object.keys(errors).length) {
          sets.push('reward_vnd = ?', 'tier_id = ?', 'completed_at = ?'); args.push(reward, tierId, now);
          stmts.push(env.DB.prepare(`INSERT INTO ctv_earnings (affiliate_id, referral_id, kind, amount_vnd, status, note, created_by, created_at) VALUES (?,?,'trip',?,'PENDING',?,?,?)`)
            .bind(r.affiliate_id, id, reward, 'Thưởng chuyến ' + r.ref, s.user, now));
        }
      }
      if (r.status === 'COMPLETED' && next !== 'COMPLETED') {
        if (!isAdmin) return forbidden();
        const paid = await env.DB.prepare(`SELECT 1 FROM ctv_earnings WHERE referral_id = ? AND (status = 'PAID' OR payout_id IS NOT NULL) LIMIT 1`).bind(id).first();
        if (paid) errors.status = 'Thưởng của đơn này đã vào kỳ thanh toán, không đổi trạng thái được';
        else stmts.push(env.DB.prepare(`UPDATE ctv_earnings SET status = 'VOID', note = COALESCE(note,'') || ' · hủy do đổi trạng thái' WHERE referral_id = ? AND status IN ('PENDING','AVAILABLE')`).bind(id));
      }
      if (Object.keys(errors).length) return json({ error: 'validation', errors }, 422);
      if (next !== r.status) {
        sets.push('status = ?'); args.push(next);
        stmts.push(env.DB.prepare('INSERT INTO ctv_referral_history (referral_id, old_status, new_status, note, changed_by, created_at) VALUES (?,?,?,?,?,?)').bind(id, r.status, next, note || null, s.user, now));
        note = '';
      }
      if (!sets.length && !stmts.length && !note) return json({ error: 'validation', errors: { _: 'Không có thay đổi' } }, 422);
      if (note) stmts.push(env.DB.prepare('INSERT INTO ctv_referral_history (referral_id, old_status, new_status, note, changed_by, created_at) VALUES (?,?,?,?,?,?)').bind(id, r.status, r.status, note, s.user, now));
      if (sets.length) stmts.unshift(env.DB.prepare(`UPDATE ctv_referrals SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).bind(...args, now, id));
      await env.DB.batch(stmts);
      await ctvAudit(env, s.user, 'referral_update', r.affiliate_id, id, `${r.status}→${next}`);
      const locked = next === 'SPAM' || next === 'CANCELLED' ? await maybeAutoLock(env, r.affiliate_id) : false;
      return json({ ok: true, affiliate_locked: locked });
    }
  }

  // Khách do CTV giới thiệu đi thêm chuyến: thưởng thêm (nếu chủ DN đã bật) trong N tháng đầu.
  if ((mm = sub.match(/^referrals\/(\d{1,10})\/repeat$/)) && m === 'POST') {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    const r = await env.DB.prepare('SELECT id, ref, affiliate_id, status, completed_at FROM ctv_referrals WHERE id = ?').bind(id).first<{ id: number; ref: string; affiliate_id: number; status: string; completed_at: string }>();
    if (!r) return json({ error: 'not_found' }, 404);
    const st = await getSettings(env.DB);
    if (r.status !== 'COMPLETED') return json({ error: 'validation', errors: { _: 'Chỉ ghi chuyến tiếp theo cho đơn đã hoàn thành' } }, 422);
    if (!(st.recurring_bonus_vnd > 0)) return json({ error: 'validation', errors: { _: 'Chưa bật thưởng chuyến lặp lại (mục Mức thưởng → Cấu hình)' } }, 422);
    const end = new Date(r.completed_at); end.setUTCMonth(end.getUTCMonth() + st.recurring_months);
    if (Date.now() > end.getTime()) return json({ error: 'validation', errors: { _: `Đã quá ${st.recurring_months} tháng kể từ chuyến đầu` } }, 422);
    const body = await readJson(req);
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 200) : '';
    await env.DB.prepare(`INSERT INTO ctv_earnings (affiliate_id, referral_id, kind, amount_vnd, status, note, created_by, created_at) VALUES (?,?,'recurring',?,'PENDING',?,?,?)`)
      .bind(r.affiliate_id, id, st.recurring_bonus_vnd, 'Chuyến tiếp theo của khách ' + r.ref + (note ? ' · ' + note : ''), s.user, now).run();
    await ctvAudit(env, s.user, 'recurring_bonus', r.affiliate_id, id, String(st.recurring_bonus_vnd));
    return json({ ok: true }, 201);
  }

  // Khách đã trả cước → mở khóa tiền được rút. Hoặc hủy khoản thưởng.
  if ((mm = sub.match(/^earnings\/(\d{1,10})\/(customer-paid|void)$/)) && m === 'POST') {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    const e = await env.DB.prepare('SELECT id, affiliate_id, referral_id, status, payout_id FROM ctv_earnings WHERE id = ?').bind(id).first<{ id: number; affiliate_id: number; referral_id: number; status: string; payout_id: number | null }>();
    if (!e) return json({ error: 'not_found' }, 404);
    if (mm[2] === 'customer-paid') {
      if (e.status !== 'PENDING') return json({ error: 'validation', errors: { _: 'Khoản này không ở trạng thái tạm tính' } }, 422);
      await env.DB.prepare(`UPDATE ctv_earnings SET status = 'AVAILABLE', available_at = ? WHERE id = ?`).bind(now, id).run();
    } else {
      if (e.status === 'PAID' || e.payout_id) return json({ error: 'validation', errors: { _: 'Khoản đã vào kỳ thanh toán, không hủy được' } }, 422);
      await env.DB.prepare(`UPDATE ctv_earnings SET status = 'VOID' WHERE id = ?`).bind(id).run();
    }
    await ctvAudit(env, s.user, 'earning_' + mm[2], e.affiliate_id, e.referral_id, String(id));
    return json({ ok: true });
  }

  // ---------- Cộng tác viên ----------
  if (sub === 'affiliates' && m === 'GET') {
    const where: string[] = []; const args: unknown[] = [];
    const st = u.searchParams.get('status');
    if (st && ['ACTIVE', 'LOCKED', 'CLOSED'].includes(st)) { where.push('a.status = ?'); args.push(st); }
    const q = (u.searchParams.get('q') || '').trim().slice(0, 60);
    if (q) { const like = '%' + q.replace(/[\\%_]/g, (x) => '\\' + x) + '%'; where.push(`(a.full_name LIKE ? ESCAPE '\\' OR a.code LIKE ? ESCAPE '\\' OR a.phone LIKE ?)`); args.push(like, like, '%' + q.replace(/\D/g, '').replace(/^0/, '') + '%'); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await env.DB.prepare(
      `SELECT a.id, a.code, a.full_name, a.phone, a.zalo, a.status, a.lock_reason, a.is_test, a.created_at, a.last_login_at,
         (SELECT COUNT(*) FROM ctv_referrals r WHERE r.affiliate_id = a.id) AS referrals,
         (SELECT COUNT(*) FROM ctv_referrals r WHERE r.affiliate_id = a.id AND r.status = 'COMPLETED') AS completed,
         (SELECT COALESCE(SUM(amount_vnd),0) FROM ctv_earnings e WHERE e.affiliate_id = a.id AND e.status = 'PENDING') AS pending_vnd,
         (SELECT COALESCE(SUM(amount_vnd),0) FROM ctv_earnings e WHERE e.affiliate_id = a.id AND e.status = 'AVAILABLE' AND e.payout_id IS NULL) AS available_vnd,
         (SELECT status FROM ctv_kyc k WHERE k.affiliate_id = a.id) AS kyc_status
       FROM ctv_affiliates a ${w} ORDER BY a.id DESC LIMIT 500`,
    ).bind(...args).all();
    return json({ items: rows.results });
  }

  if ((mm = sub.match(/^affiliates\/(\d{1,10})$/))) {
    const id = Number(mm[1]);
    const a = await env.DB.prepare('SELECT id, code, full_name, phone, zalo, status, lock_reason, consent_version, consent_at, is_test, created_at, last_login_at FROM ctv_affiliates WHERE id = ?').bind(id).first<Record<string, unknown>>();
    if (!a) return json({ error: 'not_found' }, 404);
    if (m === 'GET') {
      const [c, bal, kyc, pays] = await Promise.all([
        outcomeCounts(env.DB, id), balances(env.DB, id),
        env.DB.prepare('SELECT full_name_on_id, cccd_last4, bank_name, bank_last4, account_holder, status, reject_note, submitted_at, verified_at, verified_by FROM ctv_kyc WHERE affiliate_id = ?').bind(id).first(),
        env.DB.prepare('SELECT id, period, gross_vnd, pit_vnd, net_vnd, status, paid_at FROM ctv_payouts WHERE affiliate_id = ? ORDER BY id DESC LIMIT 24').bind(id).all(),
      ]);
      return json({ affiliate: a, counts: c, reputation: reputation(c), balances: bal, kyc: isAdmin ? kyc : kyc ? { status: (kyc as { status: string }).status } : null, payouts: isAdmin ? pays.results : [] });
    }
    if (m === 'PATCH') {
      if (!isAdmin) return forbidden();
      const body = await readJson(req);
      const st = String(body?.status || '');
      if (!['ACTIVE', 'LOCKED'].includes(st) || a.status === 'CLOSED') return json({ error: 'validation', errors: { status: 'Chỉ mở khóa hoặc khóa tài khoản đang hoạt động' } }, 422);
      const reason = typeof body?.lock_reason === 'string' ? body.lock_reason.trim().slice(0, 200) : '';
      await env.DB.prepare('UPDATE ctv_affiliates SET status = ?, lock_reason = ?, session_version = session_version + ?, updated_at = ? WHERE id = ?')
        .bind(st, st === 'LOCKED' ? reason || 'Công ty tạm khóa' : null, 0, now, id).run();
      await ctvAudit(env, s.user, st === 'LOCKED' ? 'lock' : 'unlock', id, null, reason);
      return json({ ok: true });
    }
  }

  if ((mm = sub.match(/^affiliates\/(\d{1,10})\/reset-password$/)) && m === 'POST') {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    const alpha = 'abcdefghjkmnpqrstuvwxyz23456789';
    const pw = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => alpha[b % alpha.length]).join('');
    const r = await env.DB.prepare(`UPDATE ctv_affiliates SET password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ? AND status != 'CLOSED'`)
      .bind(await pbkdf2Hash(pw, 25_000), now, id).run();
    if (!r.meta.changes) return json({ error: 'not_found' }, 404);
    await ctvAudit(env, s.user, 'reset_password', id, null);
    return json({ ok: true, temp_password: pw });
  }

  // ---------- CCCD và tài khoản (chỉ admin, mọi lần xem đều ghi nhật ký) ----------
  if ((mm = sub.match(/^affiliates\/(\d{1,10})\/kyc(?:\/(front|back))?$/))) {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    const side = mm[2];
    if (side && m === 'GET') {
      if (!env.CTV_DATA_KEY) return json({ error: 'unavailable' }, 503);
      const f = await env.DB.prepare('SELECT mime, data_enc FROM ctv_kyc_files WHERE affiliate_id = ? AND side = ?').bind(id, side).first<{ mime: string; data_enc: string }>();
      if (!f) return json({ error: 'not_found' }, 404);
      await ctvAudit(env, s.user, 'view_kyc_image', id, null, side);
      return new Response(await decryptBytes(env.CTV_DATA_KEY, f.data_enc), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' } });
    }
    if (side) return json({ error: 'not_found' }, 404);
    const k = await env.DB.prepare('SELECT * FROM ctv_kyc WHERE affiliate_id = ?').bind(id).first<Record<string, string>>();
    if (!k) return json({ error: 'not_found' }, 404);
    if (m === 'GET') {
      if (!env.CTV_DATA_KEY) return json({ error: 'unavailable' }, 503);
      await ctvAudit(env, s.user, 'view_kyc', id, null);
      return json({ full_name_on_id: k.full_name_on_id, cccd: await decryptText(env.CTV_DATA_KEY, k.cccd_enc), bank_name: k.bank_name, bank_account: await decryptText(env.CTV_DATA_KEY, k.bank_account_enc), account_holder: k.account_holder, status: k.status, submitted_at: k.submitted_at });
    }
    if (m === 'PATCH') {
      const body = await readJson(req);
      const st = String(body?.status || '');
      if (!['VERIFIED', 'REJECTED'].includes(st)) return json({ error: 'validation', errors: { status: 'Không hợp lệ' } }, 422);
      const note = typeof body?.reject_note === 'string' ? body.reject_note.trim().slice(0, 200) : '';
      if (st === 'REJECTED' && !note) return json({ error: 'validation', errors: { reject_note: 'Ghi lý do để CTV nộp lại cho đúng' } }, 422);
      await env.DB.prepare('UPDATE ctv_kyc SET status = ?, reject_note = ?, verified_at = ?, verified_by = ? WHERE affiliate_id = ?').bind(st, st === 'REJECTED' ? note : null, now, s.user, id).run();
      await ctvAudit(env, s.user, 'kyc_' + st.toLowerCase(), id, null);
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM ctv_kyc_files WHERE affiliate_id = ?').bind(id),
        env.DB.prepare('DELETE FROM ctv_kyc WHERE affiliate_id = ?').bind(id),
      ]);
      await ctvAudit(env, s.user, 'kyc_delete', id, null);
      return json({ ok: true });
    }
  }

  // ---------- Mức thưởng và cấu hình (chủ DN tự nhập, hệ thống không đặt sẵn số tiền) ----------
  if (sub === 'tiers' && m === 'POST') {
    if (!isAdmin) return forbidden();
    const body = await readJson(req);
    const v = String(body?.vehicle_label || '').trim().slice(0, 80);
    const r = String(body?.route_label || '').trim().slice(0, 80);
    const amt = int(body?.amount_vnd);
    const errors: Record<string, string> = {};
    if (v.length < 2) errors.vehicle_label = 'Nhập loại xe, ví dụ: Xe 5 – 8 tấn';
    if (r.length < 2) errors.route_label = 'Nhập tuyến, ví dụ: HCM – miền Tây';
    if (!(amt > 0) || amt > 100_000_000) errors.amount_vnd = 'Nhập số tiền thưởng (đồng)';
    if (Object.keys(errors).length) return json({ error: 'validation', errors }, 422);
    await env.DB.prepare('INSERT INTO ctv_reward_tiers (vehicle_label, route_label, amount_vnd, sort, active, created_at, updated_at) VALUES (?,?,?,?,1,?,?)').bind(v, r, amt, int(body?.sort) || 0, now, now).run();
    await ctvAudit(env, s.user, 'tier_create', null, null, `${v}|${r}|${amt}`);
    return json({ ok: true }, 201);
  }
  if ((mm = sub.match(/^tiers\/(\d{1,10})$/)) && (m === 'PATCH' || m === 'DELETE')) {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    if (m === 'DELETE') await env.DB.prepare('UPDATE ctv_reward_tiers SET active = 0, updated_at = ? WHERE id = ?').bind(now, id).run();
    else {
      const body = await readJson(req);
      const amt = int(body?.amount_vnd);
      if (!(amt > 0) || amt > 100_000_000) return json({ error: 'validation', errors: { amount_vnd: 'Số tiền không hợp lệ' } }, 422);
      await env.DB.prepare('UPDATE ctv_reward_tiers SET amount_vnd = ?, active = 1, updated_at = ? WHERE id = ?').bind(amt, now, id).run();
    }
    await ctvAudit(env, s.user, 'tier_' + m.toLowerCase(), null, null, String(id));
    return json({ ok: true });
  }
  if (sub === 'settings' && m === 'PUT') {
    if (!isAdmin) return forbidden();
    const body = await readJson(req);
    if (!body) return json({ error: 'bad_request' }, 400);
    const errors: Record<string, string> = {};
    const stmts: D1PreparedStatement[] = [];
    for (const [k, def] of Object.entries(CTV_DEFAULTS)) {
      if (body[k] === undefined) continue;
      let val: string;
      if (typeof def === 'number') {
        const n = Number(String(body[k]).replace(/[\s.]/g, '').replace(',', '.'));
        const max = k === 'pit_rate' || k === 'lock_bad_ratio' ? 1 : 1_000_000_000;
        if (!Number.isFinite(n) || n < 0 || n > max) { errors[k] = 'Không hợp lệ'; continue; }
        val = String(n);
      } else val = String(body[k]).trim().slice(0, 300);
      stmts.push(env.DB.prepare('INSERT INTO ctv_settings (key, value, updated_by, updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at').bind(k, val, s.user, now));
    }
    if (Object.keys(errors).length) return json({ error: 'validation', errors }, 422);
    if (stmts.length) await env.DB.batch(stmts);
    await ctvAudit(env, s.user, 'settings', null, null, Object.keys(body).join(','));
    return json({ ok: true, settings: await getSettings(env.DB) });
  }

  // ---------- Khách cũ (không nhận làm đơn giới thiệu) ----------
  if (sub === 'known-customers' && m === 'GET') {
    const rows = await env.DB.prepare('SELECT id, phone, tax_id, note, created_at FROM ctv_known_customers ORDER BY id DESC LIMIT 1000').all();
    return json({ items: rows.results });
  }
  if (sub === 'known-customers' && m === 'POST') {
    if (!isAdmin) return forbidden();
    const body = await readJson(req, 200_000);
    const lines = String(body?.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 2000);
    let added = 0; const bad: string[] = [];
    const stmts: D1PreparedStatement[] = [];
    for (const line of lines) {
      const parts = line.split(/[,;\t]/).map((x) => x.trim());
      const phone = normalizeVnPhone(parts[0]);
      const tax = normalizeTaxId(parts[1] || '');
      if (!phone && !(tax && tax !== 'invalid')) { bad.push(line.slice(0, 40)); continue; }
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO ctv_known_customers (phone, tax_id, note, created_at) VALUES (?,?,?,?)').bind(phone, tax && tax !== 'invalid' ? tax : null, (parts[2] || '').slice(0, 100) || null, now));
      added++;
    }
    if (stmts.length) await env.DB.batch(stmts);
    await ctvAudit(env, s.user, 'known_customers_import', null, null, String(added));
    return json({ ok: true, added, bad });
  }
  if ((mm = sub.match(/^known-customers\/(\d{1,10})$/)) && m === 'DELETE') {
    if (!isAdmin) return forbidden();
    await env.DB.prepare('DELETE FROM ctv_known_customers WHERE id = ?').bind(Number(mm[1])).run();
    return json({ ok: true });
  }

  // ---------- Thanh toán cuối tháng ----------
  if (sub === 'payouts' && m === 'GET') {
    if (!isAdmin) return forbidden();
    const period = u.searchParams.get('period') || '';
    const st = await getSettings(env.DB);
    const [rows, ready] = await Promise.all([
      env.DB.prepare(`SELECT p.id, p.period, p.gross_vnd, p.pit_vnd, p.net_vnd, p.status, p.paid_at, a.code, a.full_name, a.phone, k.bank_name, k.bank_last4, k.account_holder
        FROM ctv_payouts p JOIN ctv_affiliates a ON a.id = p.affiliate_id LEFT JOIN ctv_kyc k ON k.affiliate_id = p.affiliate_id
        ${/^\d{4}-\d{2}$/.test(period) ? 'WHERE p.period = ?' : ''} ORDER BY p.id DESC LIMIT 500`).bind(...(/^\d{4}-\d{2}$/.test(period) ? [period] : [])).all(),
      // CTV có tiền được rút nhưng chưa vào kỳ nào
      env.DB.prepare(`SELECT a.id, a.code, a.full_name, a.status, SUM(e.amount_vnd) AS available_vnd, (SELECT status FROM ctv_kyc k WHERE k.affiliate_id = a.id) AS kyc_status
        FROM ctv_earnings e JOIN ctv_affiliates a ON a.id = e.affiliate_id WHERE e.status = 'AVAILABLE' AND e.payout_id IS NULL GROUP BY a.id ORDER BY available_vnd DESC`).all(),
    ]);
    return json({ items: rows.results, ready: ready.results, settings: { min_payout_vnd: st.min_payout_vnd, pit_threshold_vnd: st.pit_threshold_vnd, pit_rate: st.pit_rate } });
  }
  if (sub === 'payouts' && m === 'POST') {
    if (!isAdmin) return forbidden();
    const body = await readJson(req);
    const period = String(body?.period || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return json({ error: 'validation', errors: { period: 'Chọn tháng (YYYY-MM)' } }, 422);
    const st = await getSettings(env.DB);
    const cands = await env.DB.prepare(
      `SELECT e.affiliate_id, SUM(e.amount_vnd) AS total FROM ctv_earnings e JOIN ctv_kyc k ON k.affiliate_id = e.affiliate_id AND k.status = 'VERIFIED'
       WHERE e.status = 'AVAILABLE' AND e.payout_id IS NULL GROUP BY e.affiliate_id`,
    ).all<{ affiliate_id: number; total: number }>();
    let created = 0; const skipped: number[] = [];
    for (const c of cands.results) {
      if (c.total < st.min_payout_vnd || c.total <= 0) { skipped.push(c.affiliate_id); continue; }
      const exists = await env.DB.prepare(`SELECT 1 FROM ctv_payouts WHERE period = ? AND affiliate_id = ? AND status != 'CANCELLED'`).bind(period, c.affiliate_id).first();
      if (exists) { skipped.push(c.affiliate_id); continue; }
      const pit = pitFor(c.total, st);
      const p = await env.DB.prepare(`INSERT INTO ctv_payouts (period, affiliate_id, gross_vnd, pit_vnd, net_vnd, status, created_by, created_at) VALUES (?,?,?,?,?,'DRAFT',?,?) RETURNING id`)
        .bind(period, c.affiliate_id, c.total, pit, c.total - pit, s.user, now).first<{ id: number }>();
      await env.DB.prepare(`UPDATE ctv_earnings SET payout_id = ? WHERE affiliate_id = ? AND status = 'AVAILABLE' AND payout_id IS NULL`).bind(p!.id, c.affiliate_id).run();
      created++;
    }
    await ctvAudit(env, s.user, 'payout_create', null, null, `${period}: ${created}`);
    return json({ ok: true, created, skipped: skipped.length }, 201);
  }
  if ((mm = sub.match(/^payouts\/(\d{1,10})\/(paid|cancel)$/)) && m === 'POST') {
    if (!isAdmin) return forbidden();
    const id = Number(mm[1]);
    const p = await env.DB.prepare('SELECT id, affiliate_id, status FROM ctv_payouts WHERE id = ?').bind(id).first<{ id: number; affiliate_id: number; status: string }>();
    if (!p) return json({ error: 'not_found' }, 404);
    if (p.status !== 'DRAFT') return json({ error: 'validation', errors: { _: 'Chỉ xử lý được khoản đang chờ chuyển' } }, 422);
    if (mm[2] === 'paid') {
      await env.DB.batch([
        env.DB.prepare(`UPDATE ctv_payouts SET status = 'PAID', paid_at = ?, paid_by = ? WHERE id = ?`).bind(now, s.user, id),
        env.DB.prepare(`UPDATE ctv_earnings SET status = 'PAID' WHERE payout_id = ?`).bind(id),
      ]);
    } else {
      await env.DB.batch([
        env.DB.prepare(`UPDATE ctv_payouts SET status = 'CANCELLED' WHERE id = ?`).bind(id),
        env.DB.prepare(`UPDATE ctv_earnings SET payout_id = NULL WHERE payout_id = ? AND status = 'AVAILABLE'`).bind(id),
      ]);
    }
    await ctvAudit(env, s.user, 'payout_' + mm[2], p.affiliate_id, null, String(id));
    return json({ ok: true });
  }
  if (sub === 'payouts/export.xlsx' && m === 'GET') {
    if (!isAdmin) return forbidden();
    if (!env.CTV_DATA_KEY) return json({ error: 'unavailable' }, 503);
    const period = u.searchParams.get('period') || '';
    if (!/^\d{4}-\d{2}$/.test(period)) return json({ error: 'validation' }, 422);
    const rows = await env.DB.prepare(
      `SELECT p.*, a.code, a.full_name, a.phone, k.full_name_on_id, k.cccd_enc, k.bank_name, k.bank_account_enc, k.account_holder
       FROM ctv_payouts p JOIN ctv_affiliates a ON a.id = p.affiliate_id LEFT JOIN ctv_kyc k ON k.affiliate_id = p.affiliate_id
       WHERE p.period = ? AND p.status != 'CANCELLED' ORDER BY a.full_name`,
    ).bind(period).all<Record<string, unknown>>();
    const data = [];
    for (const r of rows.results) {
      data.push({
        ...r,
        cccd: r.cccd_enc ? await decryptText(env.CTV_DATA_KEY, String(r.cccd_enc)) : '(đã xóa)',
        bank_account: r.bank_account_enc ? await decryptText(env.CTV_DATA_KEY, String(r.bank_account_enc)) : '(đã xóa)',
        status_vn: r.status === 'PAID' ? 'Đã chuyển' : 'Chờ chuyển', paid_vn: vnTime(r.paid_at),
      });
    }
    const cols = [
      { key: 'code', label: 'Mã CTV', width: 12 }, { key: 'full_name_on_id', label: 'Họ tên (CCCD)', width: 24 }, { key: 'cccd', label: 'Số CCCD', width: 16 },
      { key: 'phone', label: 'SĐT', width: 14 }, { key: 'bank_name', label: 'Ngân hàng', width: 18 }, { key: 'bank_account', label: 'Số tài khoản', width: 18 },
      { key: 'account_holder', label: 'Chủ tài khoản', width: 24 }, { key: 'gross_vnd', label: 'Tổng thưởng (đ)', width: 14 }, { key: 'pit_vnd', label: 'Thuế TNCN khấu trừ (đ)', width: 16 },
      { key: 'net_vnd', label: 'Thực chuyển (đ)', width: 14 }, { key: 'status_vn', label: 'Trạng thái', width: 12 }, { key: 'paid_vn', label: 'Ngày chuyển', width: 16 },
    ];
    await ctvAudit(env, s.user, 'payout_export', null, null, `${period}: ${data.length}`);
    return new Response(toXlsx(cols, data, 'Thanh toan CTV'), {
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="thanh-toan-ctv-${period}.xlsx"`, 'Cache-Control': 'no-store' },
    });
  }

  return null;
}
