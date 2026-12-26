import type { Env } from './types';

const EITAA_API_URL = 'https://eitaayar.ir/api/app/sendMessage';
const BREAKER_KEY = 'eitaa:breaker_fails';
const BREAKER_THRESHOLD = 2;
const BREAKER_TTL_SEC = 600; // 10 min cooldown

export function buildShareUrl(appUrl: string, khatmId: string): string {
  const base = appUrl.replace(/\/+$/, '');
  const startapp = encodeURIComponent(khatmId);
  const id = encodeURIComponent(khatmId);
  // Both parameters are intentional:
  // - startapp is Eitaa's deep-link contract inside the Mini App.
  // - k is a browser fallback for direct Worker links and preview/debug flows.
  return `${base}?startapp=${startapp}&k=${id}`;
}

/**
 * Sends a Markdown message through Eitaa Mini App API with circuit breaker protection.
 */
export async function sendEitaaMessage(
  env: Env,
  chatId: number,
  text: string
): Promise<boolean> {
  if (!env.EITAA_TOKEN) {
    return false;
  }

  // Circuit breaker check
  const failsRaw = await env.KV.get(BREAKER_KEY);
  if (failsRaw && parseInt(failsRaw, 10) >= BREAKER_THRESHOLD) {
    console.log(JSON.stringify({ event: 'eitaa_breaker_open', chatId }));
    return false;
  }

  try {
    const res = await fetch(EITAA_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: env.EITAA_TOKEN,
        chat_id: chatId,
        text,
        parse_mode: 'Markdown'
      })
    });

    const data = (await res.json().catch(() => ({}))) as { ok?: boolean };
    if (!res.ok || data.ok === false) {
      const nextFails = (failsRaw ? parseInt(failsRaw, 10) : 0) + 1;
      await env.KV.put(BREAKER_KEY, String(nextFails), { expirationTtl: BREAKER_TTL_SEC });
      console.log(JSON.stringify({ event: 'eitaa_send_failed', status: res.status, chatId }));
      return false;
    }

    if (failsRaw) {
      await env.KV.delete(BREAKER_KEY);
    }
    return true;
  } catch (err) {
    const nextFails = (failsRaw ? parseInt(failsRaw, 10) : 0) + 1;
    await env.KV.put(BREAKER_KEY, String(nextFails), { expirationTtl: BREAKER_TTL_SEC });
    console.log(JSON.stringify({ event: 'eitaa_send_error', err: String(err), chatId }));
    return false;
  }
}

export async function sendWelcomeIfNeeded(env: Env, userId: number, firstName: string, allowsWrite: boolean): Promise<void> {
  if (!allowsWrite || !env.EITAA_TOKEN) return;

  const row = await env.DB.prepare('SELECT welcomed FROM users WHERE id = ?')
    .bind(userId)
    .first<{ welcomed: number }>();

  if (!row || row.welcomed === 1) return;

  const link = env.APP_URL;
  const text =
    `سلام ${firstName} 🌿\n` +
    `به **هم‌نوا** خوش آمدی.\n\n` +
    `اینجا می‌تونی برای خانواده، هیئت یا گروه، ختم قرآن و ذکر گروهی بسازی، لینک رو در گروه بذاری و سهم‌ها رو زنده دنبال کنی.\n\n` +
    `[باز کردن هم‌نوا](${link})`;

  const sent = await sendEitaaMessage(env, userId, text);
  if (sent) {
    await env.DB.prepare('UPDATE users SET welcomed = 1 WHERE id = ?').bind(userId).run();
  }
}

export async function sendCompletionMessage(
  env: Env,
  userId: number,
  khatmTitle: string,
  khatmId: string
): Promise<void> {
  const link = buildShareUrl(env.APP_URL, khatmId);
  const text =
    `🎉 **ختم «${khatmTitle}» تکمیل شد**\n` +
    `قبول باشد؛ خدا خیرتان دهد.\n` +
    `[مشاهدهٔ صفحهٔ پایان ختم](${link})`;
  await sendEitaaMessage(env, userId, text);
}
