import { generateId, nowSec } from './validate';
import { buildShareUrl } from './eitaa';
import { toFaDigits } from '../shared/temporal';

export interface CreateKhatmInput {
  template_id: string;
  title: string;
  niyat?: string;
  description?: string;
  deadline?: number | null;
  target_count?: number;
  unit?: string;
  parts_count?: number;
  is_public?: boolean;
}

export interface CreatedKhatm {
  id: string;
  type: 'quran30' | 'count' | 'custom_slots';
  title: string;
  niyat: string;
  description: string;
  status: 'open';
  owner_id: number;
  target_count: number | null;
  unit: string;
  deadline: number | null;
  created_at: number;
  progress: number;
  is_public: boolean;
  share_url: string;
}

export type CreateKhatmResult =
  | { ok: true; khatm: CreatedKhatm }
  | { ok: false; status: 422; code: string; message: string };

/**
 * Shared khatm creation used by POST /khatms, recurring khatms (Cron) and memorial drafts.
 */
export async function createKhatmFromTemplate(
  db: D1Database,
  userId: number,
  input: CreateKhatmInput,
  appUrl: string
): Promise<CreateKhatmResult> {
  const tpl = await db
    .prepare('SELECT id, type, unit, target_count, parts_json FROM templates WHERE id = ?')
    .bind(input.template_id)
    .first<{
      id: string;
      type: 'quran30' | 'count' | 'custom_slots';
      unit: string;
      target_count: number | null;
      parts_json: string | null;
    }>();

  if (!tpl) {
    return { ok: false, status: 422, code: 'INVALID_TEMPLATE', message: 'قالب انتخاب‌شده یافت نشد.' };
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
      return { ok: false, status: 422, code: 'VALIDATION_ERROR', message: 'تعداد بخش باید بین ۲ تا ۱۰۰ باشد.' };
    }
    targetCount = count;
  }

  const isPublic = input.is_public ? 1 : 0;

  await db
    .prepare(
      `INSERT INTO khatms (id, owner_id, type, title, niyat, description, target_count, unit, deadline, status, is_public, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`
    )
    .bind(
      khatmId,
      userId,
      tpl.type,
      input.title,
      input.niyat ?? '',
      input.description ?? '',
      targetCount,
      unit,
      input.deadline ?? null,
      isPublic,
      now
    )
    .run();

  // Create slots for slot-based khatms using D1 batch
  if (tpl.type === 'quran30') {
    const labels: string[] = tpl.parts_json
      ? (JSON.parse(tpl.parts_json) as string[])
      : Array.from({ length: 30 }, (_, i) => `جزء ${toFaDigits(i + 1)}`);
    const stmts = labels.slice(0, 30).map((label, idx) =>
      db
        .prepare('INSERT INTO parts (khatm_id, idx, label, status) VALUES (?, ?, ?, ?)')
        .bind(khatmId, idx + 1, label, 'free')
    );
    await db.batch(stmts);
  } else if (tpl.type === 'custom_slots' && targetCount) {
    const stmts = Array.from({ length: targetCount }, (_, i) =>
      db
        .prepare('INSERT INTO parts (khatm_id, idx, label, status) VALUES (?, ?, ?, ?)')
        .bind(khatmId, i + 1, `${unit} ${toFaDigits(i + 1)}`, 'free')
    );
    await db.batch(stmts);
  }

  await db
    .prepare('INSERT INTO activity (khatm_id, user_id, kind, meta, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(khatmId, userId, 'khatm_created', JSON.stringify({ title: input.title }), now)
    .run();

  return {
    ok: true,
    khatm: {
      id: khatmId,
      type: tpl.type,
      title: input.title,
      niyat: input.niyat ?? '',
      description: input.description ?? '',
      status: 'open',
      owner_id: userId,
      target_count: targetCount,
      unit,
      deadline: input.deadline ?? null,
      created_at: now,
      progress: 0,
      is_public: Boolean(isPublic),
      share_url: buildShareUrl(appUrl, khatmId)
    }
  };
}
