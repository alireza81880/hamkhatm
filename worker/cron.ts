import type { Env } from './types';
import { buildShareUrl, sendEitaaMessage } from './eitaa';
import { nowSec } from './validate';
import { createKhatmFromTemplate } from './khatm-service';
import { nextRecurringRun, tehranJalaliParts, type RecurrenceFrequency } from '../shared/temporal';

const DAY_SEC = 86400;

/**
 * Runs every 30 minutes via Cloudflare Cron Triggers:
 * 1. Rolls up public aggregate stats into stats_daily.
 * 2. Sends opt-in reminders for open khatms near deadline (<48h) or stale (>3d), max 1 msg/user/day.
 * 3. Creates due recurring khatms (e.g. every Friday evening) and notifies the owner.
 * 4. Drafts memorial khatms on yearly anniversaries (Jalali date) and notifies the owner.
 * 5. Sends gentle reminders to participants who are holding the chain baton.
 */
export async function runScheduled(env: Env): Promise<void> {
  const now = nowSec();
  const nearDeadlineCutoff = now + 48 * 3600;
  const staleCutoff = now - 3 * DAY_SEC;
  const oneDayAgo = now - DAY_SEC;

  // 1. Roll up stats
  const dayKey = new Date().toISOString().slice(0, 10);
  const [completedRow, activeRow, contribRow] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) as c FROM khatms WHERE status = 'completed'").first<{ c: number }>(),
    env.DB.prepare("SELECT COUNT(*) as c FROM khatms WHERE status = 'open'").first<{ c: number }>(),
    env.DB.prepare("SELECT COUNT(*) as c FROM claims WHERE state = 'done'").first<{ c: number }>()
  ]);

  await env.DB.prepare(
    `INSERT INTO stats_daily (day, completed_count, active_count, contributions_count, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(day) DO UPDATE SET
       completed_count = excluded.completed_count,
       active_count = excluded.active_count,
       contributions_count = excluded.contributions_count,
       updated_at = excluded.updated_at`
  )
    .bind(dayKey, completedRow?.c ?? 0, activeRow?.c ?? 0, contribRow?.c ?? 0, now)
    .run();

  const perDayLimit = parseInt(env.REMINDER_PER_DAY || '1', 10) || 1;

  // 3. Recurring khatms (does not depend on Eitaa messaging)
  let recurringCreated = 0;
  const dueRecurring = await env.DB.prepare(
    `SELECT r.id, r.user_id, r.template_id, r.title, r.niyat, r.description, r.unit,
            r.target_count, r.parts_count, r.is_public, r.frequency, u.allows_write
     FROM recurring_khatms r
     JOIN users u ON u.id = r.user_id
     WHERE r.enabled = 1 AND r.next_run_at <= ?
     ORDER BY r.next_run_at ASC
     LIMIT 10`
  )
    .bind(now)
    .all<{
      id: string;
      user_id: number;
      template_id: string;
      title: string;
      niyat: string;
      description: string;
      unit: string;
      target_count: number | null;
      parts_count: number | null;
      is_public: number;
      frequency: RecurrenceFrequency;
      allows_write: number;
    }>();

  for (const item of dueRecurring.results) {
    const result = await createKhatmFromTemplate(
      env.DB,
      item.user_id,
      {
        template_id: item.template_id,
        title: item.title,
        niyat: item.niyat,
        description: item.description,
        unit: item.unit || undefined,
        target_count: item.target_count ?? undefined,
        parts_count: item.parts_count ?? undefined,
        is_public: item.is_public === 1
      },
      env.APP_URL
    );
    const nextRun = nextRecurringRun(item.frequency, now);
    if (!result.ok) {
      // Missing/invalid template: disable to avoid a retry loop every 30 minutes
      await env.DB.prepare('UPDATE recurring_khatms SET enabled = 0, next_run_at = ? WHERE id = ?')
        .bind(nextRun, item.id)
        .run();
      continue;
    }
    await env.DB.prepare('UPDATE recurring_khatms SET next_run_at = ?, last_run_at = ?, last_khatm_id = ? WHERE id = ?')
      .bind(nextRun, now, result.khatm.id, item.id)
      .run();
    recurringCreated++;

    if (env.EITAA_TOKEN && item.allows_write === 1) {
      const link = buildShareUrl(env.APP_URL, result.khatm.id);
      const text =
        `📅 **ختم تکرارشوندهٔ «${item.title}» ساخته شد**\n` +
        `[مشاهده و شرکت در ختم](${link})`;
      await sendEitaaMessage(env, item.user_id, text);
    }
  }

  // 4. Memorial anniversaries (Jalali date in Iran time)
  let memorialsCreated = 0;
  const todayJ = tehranJalaliParts(now);
  const memorialsDue = await env.DB.prepare(
    `SELECT m.id, m.user_id, m.name, m.relation, u.allows_write
     FROM memorials m
     JOIN users u ON u.id = m.user_id
     WHERE m.notify_enabled = 1
       AND m.anniv_jm = ? AND m.anniv_jd = ?
       AND (m.last_notified_jy IS NULL OR m.last_notified_jy != ?)
     ORDER BY m.created_at ASC
     LIMIT 10`
  )
    .bind(todayJ.jm, todayJ.jd, todayJ.jy)
    .all<{ id: string; user_id: number; name: string; relation: string; allows_write: number }>();

  for (const item of memorialsDue.results) {
    const result = await createKhatmFromTemplate(
      env.DB,
      item.user_id,
      {
        template_id: 'tpl_quran30',
        title: `یادبود ${item.name}`.slice(0, 80),
        niyat: `شادی روح ${item.name}${item.relation ? ` (${item.relation})` : ''}`.slice(0, 120),
        description: 'ختم قرآن یادبود؛ به نیابت از عزیز از دست رفته.',
        is_public: false
      },
      env.APP_URL
    );
    await env.DB.prepare('UPDATE memorials SET last_notified_jy = ? WHERE id = ?')
      .bind(todayJ.jy, item.id)
      .run();
    if (result.ok) {
      memorialsCreated++;
      if (env.EITAA_TOKEN && item.allows_write === 1) {
        const link = buildShareUrl(env.APP_URL, result.khatm.id);
        const text =
          `🕯️ **سالگرد «${item.name}» است**\n` +
          `به همین مناسبت یک ختم یادبود آماده شد:\n` +
          `[مشاهدهٔ ختم یادبود](${link})`;
        await sendEitaaMessage(env, item.user_id, text);
      }
    }
  }

  if (!env.EITAA_TOKEN) {
    console.log(JSON.stringify({ event: 'cron_completed', noToken: true, recurringCreated, memorialsCreated }));
    return;
  }

  // 2. Fetch due reminders (cap batch size at 25 per cron run to protect quota/CPU)
  const candidates = await env.DB.prepare(
    `SELECT r.user_id, r.khatm_id, k.title, k.deadline
     FROM reminders r
     JOIN users u ON u.id = r.user_id
     JOIN khatms k ON k.id = r.khatm_id
     JOIN claims c ON c.khatm_id = r.khatm_id AND c.user_id = r.user_id AND c.state = 'active'
     WHERE r.enabled = 1
       AND u.allows_write = 1
       AND k.status = 'open'
       AND r.last_sent < ?
       AND (
         (k.deadline IS NOT NULL AND k.deadline <= ? AND k.deadline > ?)
         OR (k.deadline IS NULL AND c.created_at < ?)
       )
     GROUP BY r.user_id, r.khatm_id
     LIMIT 25`
  )
    .bind(oneDayAgo, nearDeadlineCutoff, now, staleCutoff)
    .all<{ user_id: number; khatm_id: string; title: string; deadline: number | null }>();

  let sentCount = 0;

  for (const item of candidates.results) {
    // Check per-user daily cap via KV
    const quotaKey = `rem_quota:${item.user_id}:${dayKey}`;
    const usedRaw = await env.KV.get(quotaKey);
    const used = usedRaw ? parseInt(usedRaw, 10) : 0;
    if (used >= perDayLimit) continue;

    const link = buildShareUrl(env.APP_URL, item.khatm_id);
    const text =
      `⏳ یادآوری هم‌نوا\n` +
      `ختم «${item.title}» منتظر تکمیل است و سهم شما هنوز باز مانده.\n` +
      `[ادامه و ثبت انجام](${link})`;

    const ok = await sendEitaaMessage(env, item.user_id, text);
    if (ok) {
      await Promise.all([
        env.DB.prepare('UPDATE reminders SET last_sent = ? WHERE user_id = ? AND khatm_id = ?')
          .bind(now, item.user_id, item.khatm_id)
          .run(),
        env.KV.put(quotaKey, String(used + 1), { expirationTtl: DAY_SEC + 3600 })
      ]);
      sentCount++;
    }
  }

  // 5. Gentle chain reminders for active claims in chain khatms
  let chainSent = 0;
  const chainCandidates = await env.DB.prepare(
    `SELECT c.id AS claim_id, c.user_id, c.khatm_id, k.title
     FROM claims c
     JOIN khatms k ON k.id = c.khatm_id
     JOIN users u ON u.id = c.user_id
     WHERE c.state = 'active'
       AND c.created_at < ?
       AND u.allows_write = 1
       AND k.status = 'open'
       AND EXISTS (SELECT 1 FROM activity a WHERE a.khatm_id = k.id AND a.kind = 'chain_passed')
     ORDER BY c.created_at ASC
     LIMIT 15`
  )
    .bind(now - DAY_SEC)
    .all<{ claim_id: string; user_id: number; khatm_id: string; title: string }>();

  for (const item of chainCandidates.results) {
    const seenKey = `chain_rem:${item.user_id}:${item.khatm_id}:${dayKey}`;
    if (await env.KV.get(seenKey)) continue;

    const quotaKey = `rem_quota:${item.user_id}:${dayKey}`;
    const usedRaw = await env.KV.get(quotaKey);
    const used = usedRaw ? parseInt(usedRaw, 10) : 0;
    if (used >= perDayLimit) continue;

    const link = buildShareUrl(env.APP_URL, item.khatm_id);
    const text =
      `🔗 زنجیرهٔ ختم «${item.title}» منتظر شماست\n` +
      `[ادامهٔ سهم و زنجیره](${link})`;

    const ok = await sendEitaaMessage(env, item.user_id, text);
    if (ok) {
      await Promise.all([
        env.KV.put(seenKey, '1', { expirationTtl: DAY_SEC * 2 }),
        env.KV.put(quotaKey, String(used + 1), { expirationTtl: DAY_SEC + 3600 })
      ]);
      chainSent++;
    }
  }

  console.log(
    JSON.stringify({
      event: 'cron_completed',
      sentCount,
      candidates: candidates.results.length,
      recurringCreated,
      memorialsCreated,
      chainSent
    })
  );
}
