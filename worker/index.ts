import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import type { Env, AppVariables } from './types';
import {
  authEitaaSchema,
  khatmCreateSchema,
  khatmPatchSchema,
  khatmCloseSchema,
  claimCreateSchema,
  claimPatchSchema,
  reminderSchema,
  reportSchema,
  khatmIdRegex,
  zikrRoomIdRegex,
  recurringIdRegex,
  memorialIdRegex,
  zikrRoomCreateSchema,
  zikrTickSchema,
  recurringCreateSchema,
  recurringPatchSchema,
  memorialCreateSchema,
  memorialPatchSchema,
  generateId,
  nowSec
} from './validate';
import { verifyEitaaInitData, createSession, getSession, checkRateLimit } from './auth';
import { buildShareUrl, sendWelcomeIfNeeded, sendCompletionMessage } from './eitaa';
import { runScheduled } from './cron';
import { createKhatmFromTemplate } from './khatm-service';
import {
  getUpcomingOccasions,
  nextRecurringRun,
  nextAnniversaryTehran,
  gregorianToJalali,
  tehranDateParts,
  type RecurrenceFrequency
} from '../shared/temporal';

type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};

const app = new Hono<AppEnv>();

function errorJson(c: Context<AppEnv>, status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500, code: string, message: string) {
  return c.json({ code, message }, status);
}

// Security headers middleware (Eitaa iframe compatible: frame-ancestors https://*.eitaa.com, NO X-Frame-Options)
app.use('*', async (c, next) => {
  const reqId = crypto.randomUUID().slice(0, 8);
  c.set('requestId', reqId);
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Request-Id', reqId);
  if (!c.res.headers.has('Content-Security-Policy')) {
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' https://developer.eitaa.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://eitaayar.ir https://developer.eitaa.com; frame-ancestors https://*.eitaa.com https://web.eitaa.com;"
    );
  }
});

// Bearer auth middleware for protected API routes
async function requireAuth(c: Context<AppEnv>, next: Next) {
  const authHeader = c.req.header('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return errorJson(c, 401, 'UNAUTHORIZED', 'نشست شما معتبر نیست. برنامه را از ایتا دوباره باز کنید.');
  }
  const token = authHeader.slice(7).trim();
  if (token.length < 32) {
    return errorJson(c, 401, 'UNAUTHORIZED', 'توکن نشست نامعتبر است.');
  }

  const session = await getSession(c.env, token);
  if (!session) {
    return errorJson(c, 401, 'UNAUTHORIZED', 'نشست شما منقضی شده است.');
  }

  // Per-user rate limit: 60 req/min
  const allowed = await checkRateLimit(c.env.KV, `u:${session.user.id}`, 60, 60);
  if (!allowed) {
    return errorJson(c, 429, 'RATE_LIMITED', 'تعداد درخواست‌ها زیاد است؛ کمی صبر کنید.');
  }

  c.set('user', session.user);
  c.set('sessionToken', token);
  c.set('startParam', session.startParam);
  await next();
}

// Helper: compute khatm progress & check completion
async function computeKhatmSummary(db: D1Database, khatmId: string, type: string, targetCount: number | null) {
  if (type === 'count') {
    const agg = await db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN state != 'released' THEN pledged ELSE 0 END), 0) AS pledged_count,
          COALESCE(SUM(CASE WHEN state = 'done' THEN done ELSE 0 END), 0) AS done_count,
          COUNT(DISTINCT CASE WHEN state != 'released' THEN user_id END) AS participants
         FROM claims WHERE khatm_id = ?`
      )
      .bind(khatmId)
      .first<{ pledged_count: number; done_count: number; participants: number }>();

    const target = targetCount && targetCount > 0 ? targetCount : 1;
    const done = agg?.done_count ?? 0;
    const pledged = agg?.pledged_count ?? 0;
    const progress = Math.min(1, done / target);
    return { progress, done_count: done, pledged_count: pledged, participants: agg?.participants ?? 0, isComplete: done >= target };
  }

  // Slot mode (quran30 / custom_slots)
  const [partsAgg, participantsAgg] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done_count,
          SUM(CASE WHEN status IN ('claimed', 'done') THEN 1 ELSE 0 END) AS pledged_count
         FROM parts WHERE khatm_id = ?`
      )
      .bind(khatmId)
      .first<{ total: number; done_count: number; pledged_count: number }>(),
    db
      .prepare("SELECT COUNT(DISTINCT user_id) AS participants FROM claims WHERE khatm_id = ? AND state != 'released'")
      .bind(khatmId)
      .first<{ participants: number }>()
  ]);

  const total = partsAgg?.total ?? 0;
  const done = partsAgg?.done_count ?? 0;
  const pledged = partsAgg?.pledged_count ?? 0;
  const progress = total > 0 ? Math.min(1, done / total) : 0;
  return { progress, done_count: done, pledged_count: pledged, participants: participantsAgg?.participants ?? 0, isComplete: total > 0 && done >= total };
}

// ---------- Public routes ----------

app.get('/api/v1/healthz', (c) => c.json({ ok: true, ts: nowSec() }));

app.get('/api/v1/stats/public', async (c) => {
  const [completedRow, activeRow, contribRow] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) as c FROM khatms WHERE status = 'completed'").first<{ c: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as c FROM khatms WHERE status = 'open'").first<{ c: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as c FROM claims WHERE state = 'done'").first<{ c: number }>()
  ]);

  return c.json({
    completed: completedRow?.c ?? 0,
    active: activeRow?.c ?? 0,
    contributions: contribRow?.c ?? 0
  });
});

app.post('/api/v1/auth/eitaa', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = authEitaaSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 401, 'INVALID_INIT_DATA', 'دادهٔ ورود ایتا ارسال نشده یا نامعتبر است.');
  }

  const token = c.env.EITAA_TOKEN;
  if (!token) {
    console.log(JSON.stringify({ event: 'missing_eitaa_token', reqId: c.get('requestId') }));
    return errorJson(c, 500, 'SERVER_CONFIG_ERROR', 'توکن برنامه روی سرور تنظیم نشده است.');
  }

  const maxAge = parseInt(c.env.MAX_AUTH_AGE || '3600', 10) || 3600;
  const verified = await verifyEitaaInitData(parsed.data.initData, token, maxAge);
  if (!verified) {
    return errorJson(c, 401, 'INVALID_SIGNATURE', 'امضای ورود نامعتبر یا منقضی است. برنامه را دوباره از ایتا باز کنید.');
  }

  const { user, startParam } = verified;
  const now = nowSec();

  await c.env.DB.prepare(
    `INSERT INTO users (id, first_name, last_name, username, photo_url, allows_write, created_at, last_seen)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       first_name = excluded.first_name,
       last_name = excluded.last_name,
       username = excluded.username,
       photo_url = excluded.photo_url,
       allows_write = CASE WHEN excluded.allows_write = 1 THEN 1 ELSE users.allows_write END,
       last_seen = excluded.last_seen`
  )
    .bind(user.id, user.first_name, user.last_name, user.username, user.photo_url, user.allows_write ? 1 : 0, now, now)
    .run();

  const session = await createSession(c.env.KV, user.id, startParam);

  // Fire-and-forget welcome message via waitUntil (respects Worker lifecycle)
  if (user.allows_write) {
    c.executionCtx.waitUntil(sendWelcomeIfNeeded(c.env, user.id, user.first_name, true));
  }

  return c.json({
    token: session.token,
    expires_at: session.expires_at,
    start_param: startParam ?? null,
    user
  });
});

app.get('/api/v1/templates', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT id, type, title, unit, target_count, description FROM templates ORDER BY rowid ASC'
  ).all();
  return c.json(results);
});

app.get('/api/v1/occasions', (c) => {
  return c.json(getUpcomingOccasions(nowSec(), 120));
});

app.get('/api/v1/explore', async (c) => {
  const filterType = c.req.query('type') ?? '';
  const query = (c.req.query('q') ?? '').trim();
  const binds: (string | number)[] = [];
  let sql = `
    SELECT k.id, k.type, k.title, k.niyat, k.description, k.status, k.owner_id,
           k.target_count, k.unit, k.deadline, k.created_at, k.completed_at, k.is_public,
           u.first_name AS owner_name
    FROM khatms k
    JOIN users u ON u.id = k.owner_id
    WHERE k.is_public = 1 AND k.status = 'open'
  `;
  if (filterType && ['quran30', 'count', 'custom_slots'].includes(filterType)) {
    sql += ' AND k.type = ?';
    binds.push(filterType);
  }
  if (query) {
    sql += ' AND (k.title LIKE ? OR k.niyat LIKE ?)';
    binds.push(`%${query}%`, `%${query}%`);
  }
  sql += ' ORDER BY k.created_at DESC LIMIT 40';

  const { results } = await c.env.DB.prepare(sql).bind(...binds).all<{
    id: string;
    type: string;
    title: string;
    niyat: string;
    description: string;
    status: string;
    owner_id: number;
    target_count: number | null;
    unit: string;
    deadline: number | null;
    created_at: number;
    completed_at: number | null;
    is_public: number;
    owner_name: string;
  }>();

  const enriched = await Promise.all(
    results.map(async (k) => {
      const summary = await computeKhatmSummary(c.env.DB, k.id, k.type, k.target_count);
      return {
        ...k,
        is_public: k.is_public === 1,
        progress: summary.progress,
        done_count: summary.done_count,
        pledged_count: summary.pledged_count,
        participants: summary.participants,
        share_url: buildShareUrl(c.env.APP_URL, k.id)
      };
    })
  );

  return c.json(enriched);
});

// ---------- Protected routes ----------

const api = new Hono<AppEnv>();
api.use('*', requireAuth);

api.get('/me', async (c) => {
  return c.json(c.get('user'));
});

api.get('/me/claims', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT
      c.id, c.khatm_id, c.part_id, c.pledged, c.done, c.state, c.created_at, c.done_at,
      c.niyabat_for, c.niyat, c.amin_count, c.next_name,
      k.title AS khatm_title, k.type AS khatm_type, k.status AS khatm_status, k.unit AS khatm_unit, k.deadline AS khatm_deadline,
      p.label AS part_label
     FROM claims c
     JOIN khatms k ON k.id = c.khatm_id
     LEFT JOIN parts p ON p.id = c.part_id
     WHERE c.user_id = ?
     ORDER BY c.created_at DESC
     LIMIT 100`
  )
    .bind(user.id)
    .all();

  return c.json(results);
});

api.get('/me/recap', async (c) => {
  const user = c.get('user');
  const days = Math.min(3650, Math.max(1, parseInt(c.req.query('days') || '30', 10) || 30));
  const now = nowSec();
  const from = now - days * 86400;
  const db = c.env.DB;

  const [createdRow, completedRow, doneClaims, aminGivenRow, aminReceivedRow, zikrRow] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS c FROM khatms WHERE owner_id = ? AND created_at >= ?').bind(user.id, from).first<{ c: number }>(),
    db
      .prepare("SELECT COUNT(*) AS c FROM khatms WHERE owner_id = ? AND status = 'completed' AND completed_at >= ?")
      .bind(user.id, from)
      .first<{ c: number }>(),
    db
      .prepare(
        `SELECT c.id, c.done, c.part_id, c.niyabat_for, c.next_name,
                k.type AS khatm_type, k.unit AS khatm_unit
         FROM claims c
         JOIN khatms k ON k.id = c.khatm_id
         WHERE c.user_id = ? AND c.state = 'done' AND c.done_at >= ?`
      )
      .bind(user.id, from)
      .all<{
        id: string;
        done: number;
        part_id: number | null;
        niyabat_for: string;
        next_name: string;
        khatm_type: string;
        khatm_unit: string;
      }>(),
    db.prepare('SELECT COUNT(*) AS c FROM amins WHERE user_id = ? AND created_at >= ?').bind(user.id, from).first<{ c: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(c.amin_count), 0) AS c
         FROM claims c
         WHERE c.user_id = ? AND c.done_at >= ?`
      )
      .bind(user.id, from)
      .first<{ c: number }>(),
    db
      .prepare('SELECT COALESCE(SUM(count), 0) AS c FROM zikr_participants WHERE user_id = ? AND last_at >= ?')
      .bind(user.id, from)
      .first<{ c: number }>()
  ]);

  const doneRows = doneClaims.results;
  const partsDone = doneRows.filter((r) => r.part_id !== null).length;
  let countTotal = 0;
  const unitMap = new Map<string, number>();
  let chainPasses = 0;
  let giftsGiven = 0;
  for (const r of doneRows) {
    if (r.khatm_type === 'count') {
      countTotal += r.done;
      unitMap.set(r.khatm_unit || 'ذکر', (unitMap.get(r.khatm_unit || 'ذکر') ?? 0) + r.done);
    } else if (r.part_id !== null) {
      unitMap.set(r.khatm_unit || 'بخش', (unitMap.get(r.khatm_unit || 'بخش') ?? 0) + 1);
    }
    if (r.next_name) chainPasses += 1;
    if (r.niyabat_for) giftsGiven += 1;
  }

  return c.json({
    days,
    from,
    to: now,
    first_name: user.first_name,
    khatms_created: createdRow?.c ?? 0,
    khatms_completed: completedRow?.c ?? 0,
    claims_done: doneRows.length,
    parts_done: partsDone,
    count_total: countTotal,
    by_unit: Array.from(unitMap.entries()).map(([unit, total]) => ({ unit, total })),
    amins_given: aminGivenRow?.c ?? 0,
    amins_received: aminReceivedRow?.c ?? 0,
    zikr_count: zikrRow?.c ?? 0,
    chain_passes: chainPasses,
    gifts_given: giftsGiven
  });
});

api.get('/me/khatms', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT id, type, title, niyat, description, status, owner_id, target_count, unit, deadline, is_public, created_at, completed_at
     FROM khatms
     WHERE owner_id = ?
     ORDER BY created_at DESC
     LIMIT 100`
  )
    .bind(user.id)
    .all<{
      id: string;
      type: string;
      title: string;
      niyat: string;
      description: string;
      status: string;
      owner_id: number;
      target_count: number | null;
      unit: string;
      deadline: number | null;
      is_public: number;
      created_at: number;
      completed_at: number | null;
    }>();

  const enriched = await Promise.all(
    results.map(async (k) => {
      const summary = await computeKhatmSummary(c.env.DB, k.id, k.type, k.target_count);
      return {
        ...k,
        is_public: k.is_public === 1,
        progress: summary.progress,
        done_count: summary.done_count,
        participants: summary.participants,
        share_url: buildShareUrl(c.env.APP_URL, k.id)
      };
    })
  );

  return c.json(enriched);
});

api.post('/khatms', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = khatmCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'اطلاعات ختم نامعتبر است.');
  }

  const result = await createKhatmFromTemplate(c.env.DB, user.id, parsed.data, c.env.APP_URL);
  if (!result.ok) {
    return errorJson(c, result.status, result.code, result.message);
  }

  return c.json(result.khatm, 201);
});

api.get('/khatms/:id', async (c) => {
  const id = c.req.param('id');
  if (!khatmIdRegex.test(id)) {
    return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  }

  const user = c.get('user');
  const khatm = await c.env.DB.prepare(
    `SELECT k.id, k.owner_id, k.type, k.title, k.niyat, k.description, k.target_count, k.unit,
            k.deadline, k.status, k.is_public, k.created_at, k.completed_at,
            u.first_name AS owner_name
     FROM khatms k
     JOIN users u ON u.id = k.owner_id
     WHERE k.id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      owner_id: number;
      type: string;
      title: string;
      niyat: string;
      description: string;
      target_count: number | null;
      unit: string;
      deadline: number | null;
      status: string;
      is_public: number;
      created_at: number;
      completed_at: number | null;
      owner_name: string;
    }>();

  if (!khatm) {
    return errorJson(c, 404, 'NOT_FOUND', 'این ختم وجود ندارد یا حذف شده است.');
  }

  const [summary, partsRes, myClaim, reminderRow, wallRes, chainRes] = await Promise.all([
    computeKhatmSummary(c.env.DB, id, khatm.type, khatm.target_count),
    c.env.DB.prepare(
      `SELECT p.id, p.idx, p.label, p.status,
              u.first_name AS claimer_name, c.user_id AS claimer_id, c.id AS claim_id,
              COALESCE(c.niyabat_for, '') AS niyabat_for,
              COALESCE(c.niyat, '') AS niyat,
              COALESCE(c.amin_count, 0) AS amin_count,
              EXISTS(SELECT 1 FROM amins a WHERE a.claim_id = c.id AND a.user_id = ?) AS amined
       FROM parts p
       LEFT JOIN claims c ON c.part_id = p.id AND c.state != 'released'
       LEFT JOIN users u ON u.id = c.user_id
       WHERE p.khatm_id = ?
       ORDER BY p.idx ASC`
    )
      .bind(user.id, id)
      .all<{
        id: number;
        idx: number;
        label: string;
        status: string;
        claimer_name: string | null;
        claimer_id: number | null;
        claim_id: string | null;
        niyabat_for: string;
        niyat: string;
        amin_count: number;
        amined: number;
      }>(),
    c.env.DB.prepare(
      `SELECT id, khatm_id, part_id, pledged, done, state, created_at, done_at,
              niyabat_for, niyat, amin_count, next_name,
              EXISTS(SELECT 1 FROM amins a WHERE a.claim_id = claims.id AND a.user_id = ?) AS amined
       FROM claims
       WHERE khatm_id = ? AND user_id = ? AND state != 'released'
       ORDER BY created_at DESC LIMIT 1`
    )
      .bind(user.id, id, user.id)
      .first<Record<string, unknown> & { amined: number }>(),
    c.env.DB.prepare('SELECT enabled FROM reminders WHERE user_id = ? AND khatm_id = ?')
      .bind(user.id, id)
      .first<{ enabled: number }>(),
    c.env.DB.prepare(
      `SELECT c.id AS claim_id, c.user_id, u.first_name AS user_name, c.part_id, p.label AS part_label,
              c.pledged, c.done, c.state, c.niyabat_for, c.niyat, c.amin_count,
              EXISTS(SELECT 1 FROM amins a WHERE a.claim_id = c.id AND a.user_id = ?) AS amined,
              c.created_at, c.done_at
       FROM claims c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN parts p ON p.id = c.part_id
       WHERE c.khatm_id = ? AND c.state != 'released'
       ORDER BY COALESCE(c.done_at, c.created_at) DESC
       LIMIT 60`
    )
      .bind(user.id, id)
      .all<{
        claim_id: string;
        user_id: number;
        user_name: string;
        part_id: number | null;
        part_label: string | null;
        pledged: number;
        done: number;
        state: string;
        niyabat_for: string;
        niyat: string;
        amin_count: number;
        amined: number;
        created_at: number;
        done_at: number | null;
      }>(),
    c.env.DB.prepare(
      `SELECT c.id AS claim_id, c.user_id, u.first_name AS user_name, p.label AS part_label,
              c.next_name, c.done_at
       FROM claims c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN parts p ON p.id = c.part_id
       WHERE c.khatm_id = ? AND c.state = 'done' AND c.next_name != ''
       ORDER BY c.done_at ASC
       LIMIT 100`
    )
      .bind(id)
      .all()
  ]);

  return c.json({
    ...khatm,
    is_public: khatm.is_public === 1,
    progress: summary.progress,
    participants: summary.participants,
    done_count: summary.done_count,
    pledged_count: summary.pledged_count,
    share_url: buildShareUrl(c.env.APP_URL, id),
    parts: partsRes.results.map((p) => ({ ...p, amined: p.amined === 1 })),
    my_claim: myClaim ? { ...myClaim, amined: myClaim.amined === 1 } : null,
    reminder_enabled: reminderRow?.enabled === 1,
    niyat_wall: wallRes.results.map((w) => ({ ...w, amined: w.amined === 1 })),
    chain: chainRes.results
  });
});

api.patch('/khatms/:id', async (c) => {
  const id = c.req.param('id');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = khatmPatchSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'داده نامعتبر است.');
  }

  const khatm = await c.env.DB.prepare('SELECT owner_id, status FROM khatms WHERE id = ?')
    .bind(id)
    .first<{ owner_id: number; status: string }>();
  if (!khatm) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  if (khatm.owner_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'فقط برگزارکننده می‌تواند ختم را ویرایش کند.');

  const updates: string[] = [];
  const binds: (string | number | null)[] = [];
  if (parsed.data.title !== undefined) { updates.push('title = ?'); binds.push(parsed.data.title); }
  if (parsed.data.niyat !== undefined) { updates.push('niyat = ?'); binds.push(parsed.data.niyat); }
  if (parsed.data.description !== undefined) { updates.push('description = ?'); binds.push(parsed.data.description); }
  if (parsed.data.deadline !== undefined) { updates.push('deadline = ?'); binds.push(parsed.data.deadline); }
  if (parsed.data.is_public !== undefined) { updates.push('is_public = ?'); binds.push(parsed.data.is_public ? 1 : 0); }

  if (updates.length > 0) {
    binds.push(id);
    await c.env.DB.prepare(`UPDATE khatms SET ${updates.join(', ')} WHERE id = ?`).bind(...binds).run();
    await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, user.id, 'khatm_updated', JSON.stringify({ fields: Object.keys(parsed.data) }), nowSec())
      .run();
  }

  return c.json({ ok: true });
});

api.post('/khatms/:id/close', async (c) => {
  const id = c.req.param('id');
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const parsed = khatmCloseSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', 'وضعیت نامعتبر است.');
  }

  const khatm = await c.env.DB.prepare('SELECT owner_id FROM khatms WHERE id = ?')
    .bind(id)
    .first<{ owner_id: number }>();
  if (!khatm) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  if (khatm.owner_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'فقط برگزارکننده می‌تواند ختم را ببندد.');

  const now = nowSec();
  await c.env.DB.prepare('UPDATE khatms SET status = ?, completed_at = ? WHERE id = ?')
    .bind(parsed.data.status, now, id)
    .run();
  await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, user.id, 'khatm_closed', JSON.stringify({ status: parsed.data.status }), now)
    .run();

  return c.json({ ok: true, status: parsed.data.status });
});

api.post('/khatms/:id/claims', async (c) => {
  const khatmId = c.req.param('id');
  const user = c.get('user');

  const rlOk = await checkRateLimit(c.env.KV, `claim:${user.id}`, 10, 60);
  if (!rlOk) {
    return errorJson(c, 429, 'RATE_LIMITED', 'تعداد برداشتن سهم در دقیقه زیاد است؛ کمی صبر کنید.');
  }

  const body = await c.req.json().catch(() => null);
  const parsed = claimCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', 'اطلاعات سهم نامعتبر است.');
  }

  const khatm = await c.env.DB.prepare('SELECT id, type, status, target_count, unit FROM khatms WHERE id = ?')
    .bind(khatmId)
    .first<{ id: string; type: string; status: string; target_count: number | null; unit: string }>();

  if (!khatm) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  if (khatm.status !== 'open') {
    return errorJson(c, 409, 'KHATM_CLOSED', 'این ختم بسته یا تکمیل شده است.');
  }

  const now = nowSec();
  const claimId = generateId('c_', 12);

  if (khatm.type === 'count') {
    const pledged = parsed.data.pledged ?? 0;
    if (pledged <= 0) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'تعداد تعهد باید بیشتر از صفر باشد.');
    }

    const confirmNow = Boolean(parsed.data.confirm_now);
    const state = confirmNow ? 'done' : 'active';
    const doneVal = confirmNow ? pledged : 0;

    await c.env.DB.prepare(
      `INSERT INTO claims (id, khatm_id, user_id, part_id, pledged, done, state, created_at, done_at, niyabat_for, niyat)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(claimId, khatmId, user.id, pledged, doneVal, state, now, confirmNow ? now : null, parsed.data.niyabat_for ?? '', parsed.data.niyat ?? '')
      .run();

    await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(
        khatmId,
        user.id,
        confirmNow ? 'claim_done' : 'claim_created',
        JSON.stringify(confirmNow ? { done: pledged, unit: khatm.unit } : { pledged, unit: khatm.unit }),
        now
      )
      .run();

    let khatmCompleted = false;
    if (confirmNow) {
      const summary = await computeKhatmSummary(c.env.DB, khatmId, khatm.type, khatm.target_count);
      if (summary.isComplete) {
        await c.env.DB.prepare("UPDATE khatms SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'open'")
          .bind(now, khatmId)
          .run();
        khatmCompleted = true;
      }
    }

    return c.json(
      {
        id: claimId,
        khatm_id: khatmId,
        part_id: null,
        pledged,
        done: doneVal,
        state,
        created_at: now,
        done_at: confirmNow ? now : null,
        niyabat_for: parsed.data.niyabat_for ?? '',
        niyat: parsed.data.niyat ?? '',
        amin_count: 0,
        next_name: '',
        khatm_completed: khatmCompleted
      },
      201
    );
  }

  // Slot mode (atomic claim using conditional update + UNIQUE constraint)
  const partId = parsed.data.part_id;
  if (!partId) {
    return errorJson(c, 422, 'VALIDATION_ERROR', 'یک بخش را انتخاب کنید.');
  }

  const part = await c.env.DB.prepare('SELECT id, label, status FROM parts WHERE id = ? AND khatm_id = ?')
    .bind(partId, khatmId)
    .first<{ id: number; label: string; status: string }>();

  if (!part) return errorJson(c, 404, 'NOT_FOUND', 'بخش انتخاب‌شده یافت نشد.');
  if (part.status !== 'free') {
    return errorJson(c, 409, 'PART_TAKEN', 'این بخش همین الان توسط نفر دیگری برداشته شد.');
  }

  // Prevent race condition: update only if still free
  const upd = await c.env.DB.prepare("UPDATE parts SET status = 'claimed' WHERE id = ? AND status = 'free'")
    .bind(partId)
    .run();

  if (!upd.meta.changes || upd.meta.changes === 0) {
    return errorJson(c, 409, 'PART_TAKEN', 'این بخش همین الان توسط نفر دیگری برداشته شد.');
  }

  try {
    // Delete any previously released claim row holding this part_id so UNIQUE(part_id) stays clean
    await c.env.DB.prepare("DELETE FROM claims WHERE part_id = ? AND state = 'released'").bind(partId).run();
    await c.env.DB.prepare(
      `INSERT INTO claims (id, khatm_id, user_id, part_id, pledged, done, state, created_at, niyabat_for, niyat)
       VALUES (?, ?, ?, ?, 1, 0, 'active', ?, ?, ?)`
    )
      .bind(claimId, khatmId, user.id, partId, now, parsed.data.niyabat_for ?? '', parsed.data.niyat ?? '')
      .run();
  } catch {
    await c.env.DB.prepare("UPDATE parts SET status = 'free' WHERE id = ?").bind(partId).run();
    return errorJson(c, 409, 'PART_TAKEN', 'این بخش قبلاً رزرو شده است.');
  }

  await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(khatmId, user.id, 'claim_created', JSON.stringify({ label: part.label }), now)
    .run();

  return c.json(
    {
      id: claimId,
      khatm_id: khatmId,
      part_id: partId,
      pledged: 1,
      done: 0,
      state: 'active',
      created_at: now,
      done_at: null,
      niyabat_for: parsed.data.niyabat_for ?? '',
      niyat: parsed.data.niyat ?? '',
      amin_count: 0,
      next_name: ''
    },
    201
  );
});

api.patch('/claims/:id', async (c) => {
  const claimId = c.req.param('id');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = claimPatchSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', 'درخواست نامعتبر است.');
  }

  const claim = await c.env.DB.prepare(
    `SELECT c.id, c.khatm_id, c.user_id, c.part_id, c.pledged, c.done, c.state,
            c.niyabat_for, c.niyat, c.next_name,
            k.owner_id, k.type, k.title, k.status AS khatm_status, k.target_count, k.unit AS khatm_unit,
            p.label AS part_label
     FROM claims c
     JOIN khatms k ON k.id = c.khatm_id
     LEFT JOIN parts p ON p.id = c.part_id
     WHERE c.id = ?`
  )
    .bind(claimId)
    .first<{
      id: string;
      khatm_id: string;
      user_id: number;
      part_id: number | null;
      pledged: number;
      done: number;
      state: string;
      niyabat_for: string;
      niyat: string;
      next_name: string;
      owner_id: number;
      type: string;
      title: string;
      khatm_status: string;
      target_count: number | null;
      khatm_unit: string;
      part_label: string | null;
    }>();

  if (!claim) return errorJson(c, 404, 'NOT_FOUND', 'سهم یافت نشد.');

  const isOwner = claim.owner_id === user.id;
  const isClaimer = claim.user_id === user.id;
  if (!isClaimer && !(isOwner && parsed.data.state === 'released')) {
    return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه تغییر این سهم را ندارید.');
  }

  if (claim.khatm_status === 'completed' || claim.khatm_status === 'cancelled') {
    return errorJson(c, 409, 'KHATM_LOCKED', 'ختم تکمیل یا لغو شده و قابل تغییر نیست.');
  }

  const now = nowSec();
  const nextState = parsed.data.state;
  let khatmCompleted = false;

  // Optional metadata updates (niyabat / niyat / next person in the chain)
  const metaUpdates: string[] = [];
  const metaBinds: (string | number)[] = [];
  if (parsed.data.niyabat_for !== undefined) {
    metaUpdates.push('niyabat_for = ?');
    metaBinds.push(parsed.data.niyabat_for);
  }
  if (parsed.data.niyat !== undefined) {
    metaUpdates.push('niyat = ?');
    metaBinds.push(parsed.data.niyat);
  }
  if (parsed.data.next_name !== undefined) {
    metaUpdates.push('next_name = ?');
    metaBinds.push(parsed.data.next_name);
  }
  if (metaUpdates.length > 0) {
    metaBinds.push(claimId);
    await c.env.DB.prepare(`UPDATE claims SET ${metaUpdates.join(', ')} WHERE id = ?`).bind(...metaBinds).run();
  }
  const effectiveNextName =
    parsed.data.next_name !== undefined ? parsed.data.next_name : claim.next_name;

  if (nextState === 'released') {
    await c.env.DB.prepare("UPDATE claims SET state = 'released', done = 0 WHERE id = ?").bind(claimId).run();
    if (claim.part_id) {
      await c.env.DB.prepare("UPDATE parts SET status = 'free' WHERE id = ?").bind(claim.part_id).run();
    }
    await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(claim.khatm_id, user.id, 'claim_released', JSON.stringify({ label: claim.part_label ?? '', by_owner: !isClaimer }), now)
      .run();
  } else if (nextState === 'done') {
    const doneVal = claim.type === 'count' ? (parsed.data.done_count ?? claim.pledged) : 1;
    await c.env.DB.prepare("UPDATE claims SET state = 'done', done = ?, done_at = ? WHERE id = ?")
      .bind(doneVal, now, claimId)
      .run();
    if (claim.part_id) {
      await c.env.DB.prepare("UPDATE parts SET status = 'done' WHERE id = ?").bind(claim.part_id).run();
    }
    await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(claim.khatm_id, user.id, 'claim_done', JSON.stringify({ label: claim.part_label ?? '', done: doneVal }), now)
      .run();

    if (effectiveNextName) {
      await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(
          claim.khatm_id,
          user.id,
          'chain_passed',
          JSON.stringify({ label: claim.part_label ?? '', next_name: effectiveNextName, claim_id: claim.id }),
          now
        )
        .run();
    }

    // Check if entire khatm is now complete
    const summary = await computeKhatmSummary(c.env.DB, claim.khatm_id, claim.type, claim.target_count);
    if (summary.isComplete) {
      await c.env.DB.prepare("UPDATE khatms SET status = 'completed', completed_at = ? WHERE id = ? AND status = 'open'")
        .bind(now, claim.khatm_id)
        .run();
      await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(claim.khatm_id, user.id, 'khatm_completed', JSON.stringify({ title: claim.title }), now)
        .run();
      khatmCompleted = true;
      c.executionCtx.waitUntil(sendCompletionMessage(c.env, claim.owner_id, claim.title, claim.khatm_id));
    }
  } else if (nextState === 'active') {
    await c.env.DB.prepare("UPDATE claims SET state = 'active', done = 0, done_at = NULL WHERE id = ?").bind(claimId).run();
    if (claim.part_id) {
      await c.env.DB.prepare("UPDATE parts SET status = 'claimed' WHERE id = ?").bind(claim.part_id).run();
    }
    await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(claim.khatm_id, user.id, 'claim_reverted', JSON.stringify({ label: claim.part_label ?? '' }), now)
      .run();
  }

  return c.json({ ok: true, state: nextState, khatm_completed: khatmCompleted, next_name: effectiveNextName });
});

// 2) Niyat wall: «آمین» — one per user per claim (enforced by amins PK)
api.post('/claims/:id/amin', async (c) => {
  const claimId = c.req.param('id');
  const user = c.get('user');

  const rlOk = await checkRateLimit(c.env.KV, `amin:${user.id}`, 60, 60);
  if (!rlOk) {
    return errorJson(c, 429, 'RATE_LIMITED', 'تعداد آمین‌ها زیاد است؛ کمی صبر کنید.');
  }

  const claim = await c.env.DB.prepare('SELECT id, state, amin_count FROM claims WHERE id = ?')
    .bind(claimId)
    .first<{ id: string; state: string; amin_count: number }>();
  if (!claim) return errorJson(c, 404, 'NOT_FOUND', 'سهم یافت نشد.');
  if (claim.state === 'released') {
    return errorJson(c, 409, 'CLAIM_RELEASED', 'این سهم رها شده است.');
  }

  const ins = await c.env.DB.prepare(
    'INSERT OR IGNORE INTO amins (claim_id, user_id, created_at) VALUES (?, ?, ?)'
  )
    .bind(claimId, user.id, nowSec())
    .run();
  const added = Boolean(ins.meta.changes && ins.meta.changes > 0);
  if (added) {
    await c.env.DB.prepare('UPDATE claims SET amin_count = amin_count + 1 WHERE id = ?').bind(claimId).run();
  }

  const row = await c.env.DB.prepare('SELECT amin_count FROM claims WHERE id = ?')
    .bind(claimId)
    .first<{ amin_count: number }>();

  return c.json({ ok: true, amin_count: row?.amin_count ?? claim.amin_count, amined: true, already: !added });
});

api.get('/khatms/:id/activity', async (c) => {
  const id = c.req.param('id');
  const limit = Math.min(50, Math.max(1, parseInt(c.req.query('limit') || '20', 10) || 20));
  const { results } = await c.env.DB.prepare(
    `SELECT a.kind, a.meta, a.created_at, u.first_name AS user_name
     FROM activity a
     JOIN users u ON u.id = a.user_id
     WHERE a.khatm_id = ?
     ORDER BY a.created_at DESC
     LIMIT ?`
  )
    .bind(id, limit)
    .all<{ kind: string; meta: string; created_at: number; user_name: string }>();

  return c.json(
    results.map((r) => ({
      kind: r.kind,
      user_name: r.user_name,
      meta: (() => {
        try { return JSON.parse(r.meta); } catch { return {}; }
      })(),
      created_at: r.created_at
    }))
  );
});

api.post('/reminders', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = reminderSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'داده نامعتبر است.');
  }

  await c.env.DB.prepare(
    `INSERT INTO reminders (user_id, khatm_id, enabled, last_sent)
     VALUES (?, ?, ?, 0)
     ON CONFLICT(user_id, khatm_id) DO UPDATE SET enabled = excluded.enabled`
  )
    .bind(user.id, parsed.data.khatm_id, parsed.data.enabled ? 1 : 0)
    .run();

  return c.json({ ok: true, enabled: parsed.data.enabled });
});

api.post('/reports', async (c) => {
  const user = c.get('user');
  const rlOk = await checkRateLimit(c.env.KV, `report:${user.id}`, 3, 86400);
  if (!rlOk) {
    return errorJson(c, 429, 'RATE_LIMITED', 'سقف روزانه گزارش تخلف تکمیل شده است.');
  }

  const body = await c.req.json().catch(() => null);
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'دلیل گزارش را بنویسید.');
  }

  await c.env.DB.prepare('INSERT INTO reports (khatm_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(parsed.data.khatm_id, user.id, parsed.data.reason, nowSec())
    .run();

  return c.json({ ok: true }, 201);
});

// ---------- 3) Live group zekr rooms (lightweight polling, aggregate-only) ----------

interface ZikrRoomRow {
  id: string;
  khatm_id: string;
  title: string;
  unit: string;
  target_count: number;
  starts_at: number;
  ends_at: number;
  created_by: number;
  status: string;
  created_at: number;
  total_count: number;
  online_count: number;
  my_count: number;
}

const ZIKR_SUMMARY_SQL = `SELECT r.id, r.khatm_id, r.title, r.unit, r.target_count, r.starts_at, r.ends_at,
       r.created_by, r.status, r.created_at,
       COALESCE((SELECT SUM(zp.count) FROM zikr_participants zp WHERE zp.room_id = r.id), 0) AS total_count,
       COALESCE((SELECT COUNT(*) FROM zikr_participants zp WHERE zp.room_id = r.id AND zp.last_at >= ?), 0) AS online_count,
       COALESCE((SELECT zp.count FROM zikr_participants zp WHERE zp.room_id = r.id AND zp.user_id = ?), 0) AS my_count
FROM zikr_rooms r`;

const ONLINE_WINDOW_SEC = 30;

function zikrRoomSummary(r: ZikrRoomRow, now: number) {
  const phase = r.status === 'ended' || r.ends_at <= now ? 'ended' : now < r.starts_at ? 'upcoming' : 'live';
  return {
    id: r.id,
    khatm_id: r.khatm_id,
    title: r.title,
    unit: r.unit,
    target_count: r.target_count,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    created_by: r.created_by,
    status: r.status,
    created_at: r.created_at,
    total_count: r.total_count,
    online_count: r.online_count,
    my_count: r.my_count,
    phase
  };
}

async function fetchZikrRoom(db: D1Database, roomId: string, userId: number, now: number) {
  const row = await db
    .prepare(`${ZIKR_SUMMARY_SQL} WHERE r.id = ?`)
    .bind(now - ONLINE_WINDOW_SEC, userId, roomId)
    .first<ZikrRoomRow>();
  return row ? zikrRoomSummary(row, now) : null;
}

api.get('/khatms/:id/zikr-rooms', async (c) => {
  const id = c.req.param('id');
  if (!khatmIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  const user = c.get('user');
  const now = nowSec();
  const { results } = await c.env.DB.prepare(
    `${ZIKR_SUMMARY_SQL} WHERE r.khatm_id = ? ORDER BY r.starts_at DESC LIMIT 10`
  )
    .bind(now - ONLINE_WINDOW_SEC, user.id, id)
    .all<ZikrRoomRow>();
  return c.json(results.map((r) => zikrRoomSummary(r, now)));
});

api.post('/khatms/:id/zikr-rooms', async (c) => {
  const id = c.req.param('id');
  if (!khatmIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = zikrRoomCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'اطلاعات اتاق ذکر نامعتبر است.');
  }

  const khatm = await c.env.DB.prepare('SELECT id, type, status, unit FROM khatms WHERE id = ?')
    .bind(id)
    .first<{ id: string; type: string; status: string; unit: string }>();
  if (!khatm) return errorJson(c, 404, 'NOT_FOUND', 'ختم یافت نشد.');

  const now = nowSec();
  const startsAt = parsed.data.starts_at && parsed.data.starts_at > now - 300 ? parsed.data.starts_at : now;
  const durationMin = parsed.data.duration_min ?? 60;
  const endsAt = startsAt + durationMin * 60;
  const roomId = generateId('z_', 10);
  const roomUnit = khatm.type === 'count' ? khatm.unit || 'ذکر' : 'ذکر';

  await c.env.DB.prepare(
    `INSERT INTO zikr_rooms (id, khatm_id, title, unit, target_count, starts_at, ends_at, created_by, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  )
    .bind(
      roomId,
      id,
      parsed.data.title,
      roomUnit,
      parsed.data.target_count ?? 100,
      startsAt,
      endsAt,
      user.id,
      now
    )
    .run();

  const summary = await fetchZikrRoom(c.env.DB, roomId, user.id, now);
  return c.json(summary, 201);
});

api.get('/zikr-rooms/:id', async (c) => {
  const roomId = c.req.param('id');
  if (!zikrRoomIdRegex.test(roomId)) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');
  const summary = await fetchZikrRoom(c.env.DB, roomId, c.get('user').id, nowSec());
  if (!summary) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');
  return c.json(summary);
});

api.post('/zikr-rooms/:id/zikr', async (c) => {
  const roomId = c.req.param('id');
  if (!zikrRoomIdRegex.test(roomId)) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({}));
  const parsed = zikrTickSchema.safeParse(body);
  if (!parsed.success) return errorJson(c, 422, 'VALIDATION_ERROR', 'مقدار نامعتبر است.');

  const rlOk = await checkRateLimit(c.env.KV, `zikr:${user.id}`, 120, 60);
  if (!rlOk) return errorJson(c, 429, 'RATE_LIMITED', 'کمی آرام‌تر؛ چند لحظه صبر کنید.');

  const room = await c.env.DB.prepare('SELECT id, status, starts_at, ends_at FROM zikr_rooms WHERE id = ?')
    .bind(roomId)
    .first<{ id: string; status: string; starts_at: number; ends_at: number }>();
  if (!room) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');

  const now = nowSec();
  if (room.status !== 'open' || now < room.starts_at || now > room.ends_at) {
    return errorJson(c, 409, 'ROOM_NOT_LIVE', 'این اتاق ذکر الان فعال نیست.');
  }

  await c.env.DB.prepare(
    `INSERT INTO zikr_participants (room_id, user_id, count, last_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(room_id, user_id) DO UPDATE SET
       count = zikr_participants.count + excluded.count,
       last_at = excluded.last_at`
  )
    .bind(roomId, user.id, parsed.data.count, now)
    .run();

  return c.json(await fetchZikrRoom(c.env.DB, roomId, user.id, now));
});

api.post('/zikr-rooms/:id/end', async (c) => {
  const roomId = c.req.param('id');
  if (!zikrRoomIdRegex.test(roomId)) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');
  const user = c.get('user');
  const room = await c.env.DB.prepare('SELECT created_by FROM zikr_rooms WHERE id = ?')
    .bind(roomId)
    .first<{ created_by: number }>();
  if (!room) return errorJson(c, 404, 'NOT_FOUND', 'اتاق ذکر یافت نشد.');
  if (room.created_by !== user.id) {
    return errorJson(c, 403, 'FORBIDDEN', 'فقط سازندهٔ اتاق می‌تواند آن را پایان دهد.');
  }
  const now = nowSec();
  await c.env.DB.prepare("UPDATE zikr_rooms SET status = 'ended', ends_at = MIN(ends_at, ?) WHERE id = ?")
    .bind(now, roomId)
    .run();
  return c.json(await fetchZikrRoom(c.env.DB, roomId, user.id, now));
});

// ---------- 4) Recurring khatms ----------

interface RecurringRow {
  id: string;
  template_id: string;
  title: string;
  niyat: string;
  description: string;
  unit: string;
  target_count: number | null;
  parts_count: number | null;
  is_public: number;
  frequency: RecurrenceFrequency;
  hour_local: number;
  next_run_at: number;
  last_run_at: number | null;
  last_khatm_id: string | null;
  enabled: number;
  created_at: number;
  template_title: string | null;
  template_type: string | null;
}

const RECURRING_SELECT = `SELECT r.id, r.template_id, r.title, r.niyat, r.description, r.unit, r.target_count, r.parts_count,
       r.is_public, r.frequency, r.hour_local, r.next_run_at, r.last_run_at, r.last_khatm_id, r.enabled, r.created_at,
       t.title AS template_title, t.type AS template_type
FROM recurring_khatms r
LEFT JOIN templates t ON t.id = r.template_id`;

function mapRecurring(r: RecurringRow) {
  return { ...r, is_public: r.is_public === 1, enabled: r.enabled === 1 };
}

api.get('/recurring', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(`${RECURRING_SELECT} WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 50`)
    .bind(user.id)
    .all<RecurringRow>();
  return c.json(results.map(mapRecurring));
});

api.post('/recurring', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = recurringCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'اطلاعات ختم تکرارشونده نامعتبر است.');
  }
  const input = parsed.data;
  const tpl = await c.env.DB.prepare('SELECT id, title, type, unit FROM templates WHERE id = ?')
    .bind(input.template_id)
    .first<{ id: string; title: string; type: string; unit: string }>();
  if (!tpl) return errorJson(c, 422, 'INVALID_TEMPLATE', 'قالب انتخاب‌شده یافت نشد.');

  const now = nowSec();
  const id = generateId('rk_', 10);
  const nextRun = nextRecurringRun(input.frequency, now);
  await c.env.DB.prepare(
    `INSERT INTO recurring_khatms
      (id, user_id, template_id, title, niyat, description, unit, target_count, parts_count, is_public, frequency, hour_local, next_run_at, enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(
      id,
      user.id,
      input.template_id,
      input.title,
      input.niyat ?? '',
      input.description ?? '',
      input.unit || tpl.unit || '',
      input.target_count ?? null,
      input.parts_count ?? null,
      input.is_public ? 1 : 0,
      input.frequency,
      20,
      nextRun,
      now
    )
    .run();

  const row = await c.env.DB.prepare(`${RECURRING_SELECT} WHERE r.id = ?`).bind(id).first<RecurringRow>();
  return c.json(row ? mapRecurring(row) : { id }, 201);
});

api.patch('/recurring/:id', async (c) => {
  const id = c.req.param('id');
  if (!recurringIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'ختم تکرارشونده یافت نشد.');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = recurringPatchSchema.safeParse(body);
  if (!parsed.success) return errorJson(c, 422, 'VALIDATION_ERROR', 'درخواست نامعتبر است.');

  const row = await c.env.DB.prepare('SELECT id, user_id, frequency, next_run_at FROM recurring_khatms WHERE id = ?')
    .bind(id)
    .first<{ id: string; user_id: number; frequency: RecurrenceFrequency; next_run_at: number }>();
  if (!row) return errorJson(c, 404, 'NOT_FOUND', 'ختم تکرارشونده یافت نشد.');
  if (row.user_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه تغییر این ختم تکرارشونده را ندارید.');

  const now = nowSec();
  const nextRun = parsed.data.enabled && row.next_run_at <= now ? nextRecurringRun(row.frequency, now) : row.next_run_at;
  await c.env.DB.prepare('UPDATE recurring_khatms SET enabled = ?, next_run_at = ? WHERE id = ?')
    .bind(parsed.data.enabled ? 1 : 0, nextRun, id)
    .run();
  return c.json({ ok: true, enabled: parsed.data.enabled, next_run_at: nextRun });
});

api.delete('/recurring/:id', async (c) => {
  const id = c.req.param('id');
  if (!recurringIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'ختم تکرارشونده یافت نشد.');
  const user = c.get('user');
  const row = await c.env.DB.prepare('SELECT user_id FROM recurring_khatms WHERE id = ?')
    .bind(id)
    .first<{ user_id: number }>();
  if (!row) return errorJson(c, 404, 'NOT_FOUND', 'ختم تکرارشونده یافت نشد.');
  if (row.user_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه حذف این ختم تکرارشونده را ندارید.');
  await c.env.DB.prepare('DELETE FROM recurring_khatms WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

// ---------- 7) Memorials & yearly anniversaries ----------

interface MemorialRow {
  id: string;
  name: string;
  relation: string;
  memorial_date: number;
  anniv_jy: number;
  anniv_jm: number;
  anniv_jd: number;
  notify_enabled: number;
  last_notified_jy: number | null;
  created_at: number;
}

function mapMemorial(m: MemorialRow, now: number) {
  return {
    id: m.id,
    name: m.name,
    relation: m.relation,
    memorial_date: m.memorial_date,
    anniv_jm: m.anniv_jm,
    anniv_jd: m.anniv_jd,
    notify_enabled: m.notify_enabled === 1,
    last_notified_jy: m.last_notified_jy,
    created_at: m.created_at,
    anniversary_at: nextAnniversaryTehran(m.anniv_jm, m.anniv_jd, now)
  };
}

api.get('/memorials', async (c) => {
  const user = c.get('user');
  const now = nowSec();
  const { results } = await c.env.DB.prepare(
    `SELECT id, name, relation, memorial_date, anniv_jy, anniv_jm, anniv_jd, notify_enabled, last_notified_jy, created_at
     FROM memorials WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
  )
    .bind(user.id)
    .all<MemorialRow>();
  return c.json(results.map((m) => mapMemorial(m, now)));
});

api.post('/memorials', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = memorialCreateSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'اطلاعات یادبود نامعتبر است.');
  }
  const now = nowSec();
  const g = tehranDateParts(parsed.data.memorial_date);
  const j = gregorianToJalali(g.gy, g.gm, g.gd);
  const id = generateId('m_', 10);
  await c.env.DB.prepare(
    `INSERT INTO memorials (id, user_id, name, relation, memorial_date, anniv_jy, anniv_jm, anniv_jd, notify_enabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      user.id,
      parsed.data.name,
      parsed.data.relation ?? '',
      parsed.data.memorial_date,
      j.jy,
      j.jm,
      j.jd,
      parsed.data.notify_enabled ? 1 : 0,
      now
    )
    .run();
  const row = await c.env.DB.prepare(
    `SELECT id, name, relation, memorial_date, anniv_jy, anniv_jm, anniv_jd, notify_enabled, last_notified_jy, created_at
     FROM memorials WHERE id = ?`
  )
    .bind(id)
    .first<MemorialRow>();
  return c.json(row ? mapMemorial(row, now) : { id }, 201);
});

api.patch('/memorials/:id', async (c) => {
  const id = c.req.param('id');
  if (!memorialIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const parsed = memorialPatchSchema.safeParse(body);
  if (!parsed.success) return errorJson(c, 422, 'VALIDATION_ERROR', 'درخواست نامعتبر است.');
  const row = await c.env.DB.prepare('SELECT user_id FROM memorials WHERE id = ?')
    .bind(id)
    .first<{ user_id: number }>();
  if (!row) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  if (row.user_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه تغییر این یادبود را ندارید.');

  const updates: string[] = [];
  const binds: (string | number)[] = [];
  if (parsed.data.name !== undefined) {
    updates.push('name = ?');
    binds.push(parsed.data.name);
  }
  if (parsed.data.relation !== undefined) {
    updates.push('relation = ?');
    binds.push(parsed.data.relation);
  }
  if (parsed.data.notify_enabled !== undefined) {
    updates.push('notify_enabled = ?');
    binds.push(parsed.data.notify_enabled ? 1 : 0);
  }
  if (updates.length > 0) {
    binds.push(id);
    await c.env.DB.prepare(`UPDATE memorials SET ${updates.join(', ')} WHERE id = ?`).bind(...binds).run();
  }
  return c.json({ ok: true });
});

api.delete('/memorials/:id', async (c) => {
  const id = c.req.param('id');
  if (!memorialIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  const user = c.get('user');
  const row = await c.env.DB.prepare('SELECT user_id FROM memorials WHERE id = ?')
    .bind(id)
    .first<{ user_id: number }>();
  if (!row) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  if (row.user_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه حذف این یادبود را ندارید.');
  await c.env.DB.prepare('DELETE FROM memorials WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

api.post('/memorials/:id/khatm', async (c) => {
  const id = c.req.param('id');
  if (!memorialIdRegex.test(id)) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  const user = c.get('user');
  const row = await c.env.DB.prepare('SELECT user_id, name, relation FROM memorials WHERE id = ?')
    .bind(id)
    .first<{ user_id: number; name: string; relation: string }>();
  if (!row) return errorJson(c, 404, 'NOT_FOUND', 'یادبود یافت نشد.');
  if (row.user_id !== user.id) return errorJson(c, 403, 'FORBIDDEN', 'شما اجازه ساخت ختم برای این یادبود را ندارید.');

  const result = await createKhatmFromTemplate(
    c.env.DB,
    user.id,
    {
      template_id: 'tpl_quran30',
      title: `یادبود ${row.name}`.slice(0, 80),
      niyat: `شادی روح ${row.name}${row.relation ? ` (${row.relation})` : ''}`.slice(0, 120),
      description: 'ختم قرآن یادبود؛ به نیابت از عزیز از دست رفته.',
      is_public: false
    },
    c.env.APP_URL
  );
  if (!result.ok) return errorJson(c, result.status, result.code, result.message);
  return c.json(result.khatm, 201);
});

app.route('/api/v1', api);

// Fallback for unknown API routes
app.all('/api/*', (c) => errorJson(c, 404, 'NOT_FOUND', 'آدرس API یافت نشد.'));

// Serve static SPA assets from ./dist
app.all('*', async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://developer.eitaa.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://eitaayar.ir https://developer.eitaa.com; frame-ancestors https://*.eitaa.com https://web.eitaa.com;"
  );
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
});

app.onError((err, c) => {
  console.log(JSON.stringify({ event: 'unhandled_error', reqId: c.get('requestId'), err: String(err) }));
  return errorJson(c, 500, 'INTERNAL_ERROR', 'مشکلی در سرور پیش آمد. کمی بعد دوباره تلاش کنید.');
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(env));
  }
};
