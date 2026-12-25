import type { Env } from './types';
import { buildShareUrl, sendEitaaMessage } from './eitaa';
import { nowSec } from './validate';

const DAY_SEC = 86400;

/**
 * Runs every 30 minutes via Cloudflare Cron Triggers:
 * 1. Sends opt-in reminders for open khatms near deadline (<48h) or stale (>3d), max 1 msg/user/day.
 * 2. Rolls up public aggregate stats into stats_daily.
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

  if (!env.EITAA_TOKEN) {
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

  const perDayLimit = parseInt(env.REMINDER_PER_DAY || '1', 10) || 1;
  let sentCount = 0;

  for (const item of candidates.results) {
    // Check per-user daily cap via KV
    const quotaKey = `rem_quota:${item.user_id}:${dayKey}`;
    const usedRaw = await env.KV.get(quotaKey);
    const used = usedRaw ? parseInt(usedRaw, 10) : 0;
    if (used >= perDayLimit) continue;

    const link = buildShareUrl(env.APP_URL, item.khatm_id);
    const text =
      `⏳ یادآوری هم‌ختم\n` +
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

  console.log(JSON.stringify({ event: 'cron_completed', sentCount, candidates: candidates.results.length }));
}
