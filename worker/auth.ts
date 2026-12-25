import type { Env, AuthUser, SessionData } from './types';
import { generateToken, nowSec } from './validate';

export interface VerifiedInitData {
  user: AuthUser;
  startParam?: string;
  authDate: number;
}

const SESSION_TTL_SEC = 7 * 24 * 3600; // 7 days

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function hmacSha256(keyBytes: Uint8Array<ArrayBuffer>, message: string): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

/**
 * Verifies Eitaa WebApp initData per HMAC-SHA256 specification:
 * secret = HMAC_SHA256(key="WebAppData", msg=EITAA_TOKEN)
 * expected = HMAC_SHA256(key=secret, msg=sorted_kv_lines)
 */
export async function verifyEitaaInitData(
  initData: string,
  botToken: string,
  maxAuthAgeSec: number
): Promise<VerifiedInitData | null> {
  const params = new URLSearchParams(initData);
  const hashHex = params.get('hash');
  if (!hashHex) return null;

  const providedHash = hexToBytes(hashHex);
  if (!providedHash || providedHash.length !== 32) return null;

  const pairs: string[] = [];
  params.forEach((v, k) => {
    if (k === 'hash') return;
    pairs.push(`${k}=${v}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const encoder = new TextEncoder();
  const secretKey = await hmacSha256(encoder.encode('WebAppData'), botToken);
  const expectedHash = await hmacSha256(secretKey, dataCheckString);

  if (!timingSafeEqual(expectedHash, providedHash)) {
    return null;
  }

  const authDateStr = params.get('auth_date');
  const authDate = authDateStr ? parseInt(authDateStr, 10) : 0;
  const now = nowSec();
  if (!Number.isFinite(authDate) || authDate <= 0 || now - authDate > maxAuthAgeSec || authDate - now > 300) {
    return null;
  }

  const userJson = params.get('user');
  if (!userJson) return null;

  let parsedUser: Record<string, unknown>;
  try {
    parsedUser = JSON.parse(userJson);
  } catch {
    return null;
  }

  const userId = Number(parsedUser.id);
  if (!Number.isInteger(userId) || userId <= 0) return null;

  const user: AuthUser = {
    id: userId,
    first_name: String(parsedUser.first_name ?? 'کاربر').slice(0, 64),
    last_name: String(parsedUser.last_name ?? '').slice(0, 64),
    username: String(parsedUser.username ?? '').slice(0, 64),
    photo_url: String(parsedUser.photo_url ?? '').slice(0, 512),
    allows_write: Boolean(parsedUser.allows_write_to_pm)
  };

  const rawStartParam = params.get('start_param') ?? undefined;
  const startParam =
    rawStartParam && /^(k_[a-z0-9]{10}|chain_k_[a-z0-9]{10}_\d{1,3})$/.test(rawStartParam)
      ? rawStartParam
      : undefined;

  return { user, startParam, authDate };
}

export async function createSession(
  kv: KVNamespace,
  userId: number,
  startParam?: string
): Promise<{ token: string; expires_at: number }> {
  const token = generateToken(32);
  const created_at = nowSec();
  const data: SessionData = { user_id: userId, start_param: startParam, created_at };
  await kv.put(`sess:${token}`, JSON.stringify(data), { expirationTtl: SESSION_TTL_SEC });
  return { token, expires_at: created_at + SESSION_TTL_SEC };
}

export async function getSession(env: Env, token: string): Promise<{ user: AuthUser; startParam?: string } | null> {
  const raw = await env.KV.get(`sess:${token}`);
  if (!raw) return null;

  let session: SessionData;
  try {
    session = JSON.parse(raw) as SessionData;
  } catch {
    return null;
  }

  const row = await env.DB.prepare(
    'SELECT id, first_name, last_name, username, photo_url, allows_write FROM users WHERE id = ?'
  )
    .bind(session.user_id)
    .first<{
      id: number;
      first_name: string;
      last_name: string;
      username: string;
      photo_url: string;
      allows_write: number;
    }>();

  if (!row) return null;

  return {
    user: {
      id: row.id,
      first_name: row.first_name,
      last_name: row.last_name ?? '',
      username: row.username ?? '',
      photo_url: row.photo_url ?? '',
      allows_write: row.allows_write === 1
    },
    startParam: session.start_param
  };
}

/**
 * Simple KV-backed fixed-window rate limiter.
 * Returns true if allowed, false if exceeded.
 */
export async function checkRateLimit(
  kv: KVNamespace,
  bucket: string,
  limit: number,
  windowSec: number
): Promise<boolean> {
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  const key = `rl:${bucket}:${windowId}`;
  const currentRaw = await kv.get(key);
  const current = currentRaw ? parseInt(currentRaw, 10) : 0;
  if (current >= limit) {
    return false;
  }
  await kv.put(key, String(current + 1), { expirationTtl: windowSec + 60 });
  return true;
}
