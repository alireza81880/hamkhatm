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
  generateId,
  nowSec
} from './validate';
import { verifyEitaaInitData, createSession, getSession, checkRateLimit } from './auth';
import { buildShareUrl, sendWelcomeIfNeeded, sendCompletionMessage } from './eitaa';
import { runScheduled } from './cron';

type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};

const app = new Hono<AppEnv>();

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
function toFaDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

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
    return errorJson(c, 401, 'UNAUTHORIZED', 'نشست شما معتبر نیست. لطفاً برنامه را از ایتا باز کنید.');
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

api.get('/me/khatms', async (c) => {
  const user = c.get('user');
  const { results } = await c.env.DB.prepare(
    `SELECT id, type, title, niyat, description, status, owner_id, target_count, unit, deadline, created_at, completed_at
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
      created_at: number;
      completed_at: number | null;
    }>();

  const enriched = await Promise.all(
    results.map(async (k) => {
      const summary = await computeKhatmSummary(c.env.DB, k.id, k.type, k.target_count);
      return {
        ...k,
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

  const input = parsed.data;
  const tpl = await c.env.DB.prepare('SELECT id, type, unit, target_count, parts_json FROM templates WHERE id = ?')
    .bind(input.template_id)
    .first<{ id: string; type: 'quran30' | 'count' | 'custom_slots'; unit: string; target_count: number | null; parts_json: string | null }>();

  if (!tpl) {
    return errorJson(c, 422, 'INVALID_TEMPLATE', 'قالب انتخاب‌شده یافت نشد.');
  }

  const khatmId = generateId('k_', 10);
  const now = nowSec();
  const unit = (input.unit && input.unit.length > 0 ? input.unit : tpl.unit) || 'سهم';

  let targetCount: number | null = tpl.target_count;
  if (tpl.type === 'quran30') {
    targetCount = 30;
  } else if (tpl.type === 'count') {
    targetCount = input.target_count ?? tpl.target_count ?? 1000;
  } else if (tpl.type === 'custom_slots') {
    const count = input.parts_count ?? input.target_count ?? tpl.target_count ?? 12;
    if (count < 2 || count > 100) {
      return errorJson(c, 422, 'VALIDATION_ERROR', 'تعداد بخش باید بین ۲ تا ۱۰۰ باشد.');
    }
    targetCount = count;
  }

  await c.env.DB.prepare(
    `INSERT INTO khatms (id, owner_id, type, title, niyat, description, target_count, unit, deadline, status, is_public, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
  )
    .bind(
      khatmId,
      user.id,
      tpl.type,
      input.title,
      input.niyat ?? '',
      input.description ?? '',
      targetCount,
      unit,
      input.deadline ?? null,
      input.is_public ? 1 : 0,
      now
    )
    .run();

  // Create slots for slot-based khatms using D1 batch
  if (tpl.type === 'quran30') {
    const labels: string[] = tpl.parts_json
      ? (JSON.parse(tpl.parts_json) as string[])
      : Array.from({ length: 30 }, (_, i) => `جزء ${toFaDigits(i + 1)}`);
    const stmts = labels.slice(0, 30).map((label, idx) =>
      c.env.DB.prepare('INSERT INTO parts (khatm_id, idx, label, status) VALUES (?, ?, ?, ?)')
        .bind(khatmId, idx + 1, label, 'free')
    );
    await c.env.DB.batch(stmts);
  } else if (tpl.type === 'custom_slots' && targetCount) {
    const stmts = Array.from({ length: targetCount }, (_, i) =>
      c.env.DB.prepare('INSERT INTO parts (khatm_id, idx, label, status) VALUES (?, ?, ?, ?)')
        .bind(khatmId, i + 1, `${unit} ${toFaDigits(i + 1)}`, 'free')
    );
    await c.env.DB.batch(stmts);
  }

  // Activity log
  await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(khatmId, user.id, 'khatm_created', JSON.stringify({ title: input.title }), now)
    .run();

  return c.json(
    {
      id: khatmId,
      type: tpl.type,
      title: input.title,
      niyat: input.niyat ?? '',
      description: input.description ?? '',
      status: 'open',
      owner_id: user.id,
      target_count: targetCount,
      unit,
      deadline: input.deadline ?? null,
      created_at: now,
      progress: 0,
      share_url: buildShareUrl(c.env.APP_URL, khatmId)
    },
    201
  );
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

  const [summary, partsRes, myClaim, reminderRow] = await Promise.all([
    computeKhatmSummary(c.env.DB, id, khatm.type, khatm.target_count),
    c.env.DB.prepare(
      `SELECT p.id, p.idx, p.label, p.status,
              u.first_name AS claimer_name, c.user_id AS claimer_id, c.id AS claim_id
       FROM parts p
       LEFT JOIN claims c ON c.part_id = p.id AND c.state != 'released'
       LEFT JOIN users u ON u.id = c.user_id
       WHERE p.khatm_id = ?
       ORDER BY p.idx ASC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT id, khatm_id, part_id, pledged, done, state, created_at, done_at
       FROM claims
       WHERE khatm_id = ? AND user_id = ? AND state != 'released'
       ORDER BY created_at DESC LIMIT 1`
    )
      .bind(id, user.id)
      .first(),
    c.env.DB.prepare('SELECT enabled FROM reminders WHERE user_id = ? AND khatm_id = ?')
      .bind(user.id, id)
      .first<{ enabled: number }>()
  ]);

  return c.json({
    ...khatm,
    is_public: khatm.is_public === 1,
    progress: summary.progress,
    participants: summary.participants,
    done_count: summary.done_count,
    pledged_count: summary.pledged_count,
    share_url: buildShareUrl(c.env.APP_URL, id),
    parts: partsRes.results,
    my_claim: myClaim ?? null,
    reminder_enabled: reminderRow?.enabled === 1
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
      `INSERT INTO claims (id, khatm_id, user_id, part_id, pledged, done, state, created_at, done_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)`
    )
      .bind(claimId, khatmId, user.id, pledged, doneVal, state, now, confirmNow ? now : null)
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
      { id: claimId, khatm_id: khatmId, part_id: null, pledged, done: doneVal, state, created_at: now, khatm_completed: khatmCompleted },
      201
    );
  }

  // Slot mode (atomic claim using conditional update + UNIQUE constraint)
  const partId = parsed.data.part_id;
  if (!partId) {
    return errorJson(c, 422, 'VALIDATION_ERROR', 'لطفاً یک بخش را انتخاب کنید.');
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
      `INSERT INTO claims (id, khatm_id, user_id, part_id, pledged, done, state, created_at)
       VALUES (?, ?, ?, ?, 1, 0, 'active', ?)`
    )
      .bind(claimId, khatmId, user.id, partId, now)
      .run();
  } catch {
    await c.env.DB.prepare("UPDATE parts SET status = 'free' WHERE id = ?").bind(partId).run();
    return errorJson(c, 409, 'PART_TAKEN', 'این بخش قبلاً رزرو شده است.');
  }

  await c.env.DB.prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(khatmId, user.id, 'claim_created', JSON.stringify({ label: part.label }), now)
    .run();

  return c.json(
    { id: claimId, khatm_id: khatmId, part_id: partId, pledged: 1, done: 0, state: 'active', created_at: now },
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
            k.owner_id, k.type, k.title, k.status AS khatm_status, k.target_count,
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
      owner_id: number;
      type: string;
      title: string;
      khatm_status: string;
      target_count: number | null;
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

  return c.json({ ok: true, state: nextState, khatm_completed: khatmCompleted });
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
    return errorJson(c, 422, 'VALIDATION_ERROR', parsed.error.issues[0]?.message ?? 'لطفاً دلیل را وارد کنید.');
  }

  await c.env.DB.prepare('INSERT INTO reports (khatm_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(parsed.data.khatm_id, user.id, parsed.data.reason, nowSec())
    .run();

  return c.json({ ok: true }, 201);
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
  return errorJson(c, 500, 'INTERNAL_ERROR', 'خطای غیرمنتظره در سرور رخ داد.');
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(env));
  }
};
