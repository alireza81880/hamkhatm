import type {
  User,
  Template,
  Khatm,
  KhatmDetail,
  Claim,
  ActivityItem,
  PublicStats,
  Part,
  ApiError
} from './api';

const STORAGE_KEY = 'hamkhatm_local_state_v1';
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const toFa = (n: number) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
const nowSec = () => Math.floor(Date.now() / 1000);

function randId(prefix: string, len = 10): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${out}`;
}

export const DEMO_USER: User = {
  id: 10001,
  first_name: 'علیرضا',
  last_name: '',
  username: 'hamkhatm_demo',
  photo_url: '',
  allows_write: true
};

export const DEMO_TEMPLATES: Template[] = [
  {
    id: 'tpl_quran30',
    type: 'quran30',
    title: 'ختم قرآن کریم (۳۰ جزء)',
    unit: 'جزء',
    target_count: 30,
    description: 'تقسیم ۳۰ جزء قرآن کریم بین اعضای خانواده، هیئت یا گروه با رهگیری زنده.'
  },
  {
    id: 'tpl_salawat',
    type: 'count',
    title: 'ختم صلوات دسته‌جمعی',
    unit: 'صلوات',
    target_count: 14000,
    description: 'تعداد دلخواه صلوات — هر عضو تعهد خود را ثبت می‌کند و جمع کل لحظه‌ای بالا می‌رود.'
  },
  {
    id: 'tpl_ziyarat',
    type: 'count',
    title: 'چلهٔ زیارت عاشورا / دعای فرج',
    unit: 'مرتبه',
    target_count: 40,
    description: 'همراهی گروهی در خواندن زیارت عاشورا، دعای توسل یا دعای فرج.'
  },
  {
    id: 'tpl_tasbih',
    type: 'count',
    title: 'تسبیحات و ذکر شمارشی',
    unit: 'ذکر',
    target_count: 1000,
    description: 'ذکر استغفار، صلوات کوتاه یا سبحان‌الله با شمارش جمعی ساده.'
  },
  {
    id: 'tpl_custom_slots',
    type: 'custom_slots',
    title: 'هدف بخش‌بندی‌شدهٔ سفارشی',
    unit: 'بخش',
    target_count: 12,
    description: 'مناسب ختم سوره، حدیث کساء یا مطالعهٔ گروهی با تعداد بخش دلخواه.'
  }
];

interface StoredKhatm {
  id: string;
  owner_id: number;
  owner_name: string;
  type: 'quran30' | 'count' | 'custom_slots';
  title: string;
  niyat: string;
  description: string;
  target_count: number | null;
  unit: string;
  deadline: number | null;
  status: 'open' | 'completed' | 'closed' | 'cancelled';
  created_at: number;
  completed_at: number | null;
  parts: Part[];
  reminders: boolean;
  is_public?: boolean;
}

interface StoredClaim {
  id: string;
  khatm_id: string;
  user_id: number;
  user_name: string;
  part_id: number | null;
  pledged: number;
  done: number;
  state: 'active' | 'done' | 'released';
  created_at: number;
  done_at: number | null;
}

interface StoredActivity {
  khatm_id: string;
  user_name: string;
  kind: string;
  meta: Record<string, unknown>;
  created_at: number;
}

interface LocalState {
  khatms: StoredKhatm[];
  claims: StoredClaim[];
  activity: StoredActivity[];
}

function seedState(): LocalState {
  const now = nowSec();
  const quranId = 'k_quran00001';
  const salawatId = 'k_salawat002';
  const ziyaratId = 'k_ziyarat003';

  const names = ['مریم', 'حسین', 'فاطمه', 'مهدی', 'زهرا', 'سجاد', 'نرگس', 'امیر'];
  const parts: Part[] = Array.from({ length: 30 }, (_, i) => {
    const idx = i + 1;
    let status: 'free' | 'claimed' | 'done' = 'free';
    let claimer_name: string | null = null;
    let claimer_id: number | null = null;
    let claim_id: string | null = null;

    if (idx <= 9) {
      status = 'done';
      claimer_name = names[i % names.length];
      claimer_id = 2000 + i;
      claim_id = `c_seed_d_${idx}`;
    } else if (idx === 10) {
      status = 'claimed';
      claimer_name = DEMO_USER.first_name;
      claimer_id = DEMO_USER.id;
      claim_id = 'c_seed_me_10';
    } else if (idx <= 14) {
      status = 'claimed';
      claimer_name = names[i % names.length];
      claimer_id = 2000 + i;
      claim_id = `c_seed_c_${idx}`;
    }

    return {
      id: idx,
      idx,
      label: `جزء ${toFa(idx)}`,
      status,
      claimer_name,
      claimer_id,
      claim_id
    };
  });

  const khatms: StoredKhatm[] = [
    {
      id: quranId,
      owner_id: DEMO_USER.id,
      owner_name: DEMO_USER.first_name,
      type: 'quran30',
      title: 'ختم قرآن شب جمعه',
      niyat: 'شادی روح اموات و عاقبت‌به‌خیری جمع',
      description: 'هر کدام از دوستان یک جزء بردارید و پس از قرائت روی دکمهٔ «انجام شد» بزنید.',
      target_count: 30,
      unit: 'جزء',
      deadline: now + 3 * 86400,
      status: 'open',
      is_public: true,
      created_at: now - 2 * 86400,
      completed_at: null,
      parts,
      reminders: true
    },
    {
      id: salawatId,
      owner_id: DEMO_USER.id,
      owner_name: DEMO_USER.first_name,
      type: 'count',
      title: 'ختم ۱۴ هزار صلوات',
      niyat: 'تعجیل در فرج امام زمان (عج)',
      description: 'هر تعدادی که در توان شماست تعهد کنید تا با هم به عدد ۱۴٬۰۰۰ برسیم.',
      target_count: 14000,
      unit: 'صلوات',
      deadline: now + 6 * 86400,
      status: 'open',
      is_public: true,
      created_at: now - 86400,
      completed_at: null,
      parts: [],
      reminders: false
    },
    {
      id: ziyaratId,
      owner_id: 2001,
      owner_name: 'مریم',
      type: 'count',
      title: 'چلهٔ زیارت عاشورا',
      niyat: 'شفای بیماران',
      description: 'با همدلی و دعا کنار هم این چله را کامل کردیم. قبول باشد.',
      target_count: 40,
      unit: 'مرتبه',
      deadline: null,
      status: 'completed',
      created_at: now - 12 * 86400,
      completed_at: now - 2 * 86400,
      parts: [],
      reminders: false
    }
  ];

  const claims: StoredClaim[] = [
    ...parts
      .filter((p) => p.claim_id)
      .map((p) => ({
        id: p.claim_id!,
        khatm_id: quranId,
        user_id: p.claimer_id!,
        user_name: p.claimer_name!,
        part_id: p.id,
        pledged: 1,
        done: p.status === 'done' ? 1 : 0,
        state: (p.status === 'done' ? 'done' : 'active') as 'done' | 'active',
        created_at: now - 3600 * (30 - p.idx),
        done_at: p.status === 'done' ? now - 3600 * 2 : null
      })),
    {
      id: 'c_sal_1',
      khatm_id: salawatId,
      user_id: 2002,
      user_name: 'حسین',
      part_id: null,
      pledged: 3000,
      done: 3000,
      state: 'done',
      created_at: now - 18000,
      done_at: now - 7200
    },
    {
      id: 'c_sal_2',
      khatm_id: salawatId,
      user_id: 2003,
      user_name: 'فاطمه',
      part_id: null,
      pledged: 2400,
      done: 2400,
      state: 'done',
      created_at: now - 14000,
      done_at: now - 5400
    },
    {
      id: 'c_sal_me',
      khatm_id: salawatId,
      user_id: DEMO_USER.id,
      user_name: DEMO_USER.first_name,
      part_id: null,
      pledged: 500,
      done: 0,
      state: 'active',
      created_at: now - 3600,
      done_at: null
    },
    {
      id: 'c_ziy_done',
      khatm_id: ziyaratId,
      user_id: DEMO_USER.id,
      user_name: DEMO_USER.first_name,
      part_id: null,
      pledged: 40,
      done: 40,
      state: 'done',
      created_at: now - 10 * 86400,
      done_at: now - 2 * 86400
    }
  ];

  const activity: StoredActivity[] = [
    { khatm_id: quranId, user_name: 'نرگس', kind: 'claim_done', meta: { label: 'جزء ۹' }, created_at: now - 1200 },
    { khatm_id: quranId, user_name: 'علیرضا', kind: 'claim_created', meta: { label: 'جزء ۱۰' }, created_at: now - 2400 },
    { khatm_id: quranId, user_name: 'سجاد', kind: 'claim_done', meta: { label: 'جزء ۸' }, created_at: now - 4800 },
    { khatm_id: quranId, user_name: 'مریم', kind: 'claim_created', meta: { label: 'جزء ۱۱' }, created_at: now - 7200 },
    { khatm_id: quranId, user_name: 'علیرضا', kind: 'khatm_created', meta: { title: 'ختم قرآن شب جمعه' }, created_at: now - 2 * 86400 },
    { khatm_id: salawatId, user_name: 'فاطمه', kind: 'claim_done', meta: { done: 2400 }, created_at: now - 5400 },
    { khatm_id: salawatId, user_name: 'حسین', kind: 'claim_done', meta: { done: 3000 }, created_at: now - 7200 },
    { khatm_id: salawatId, user_name: 'علیرضا', kind: 'claim_created', meta: { pledged: 500, unit: 'صلوات' }, created_at: now - 3600 }
  ];

  return { khatms, claims, activity };
}

function loadState(): LocalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as LocalState;
  } catch { /* ignore */ }
  const seeded = seedState();
  saveState(seeded);
  return seeded;
}

function saveState(state: LocalState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* ignore */ }
}

function computeSummary(state: LocalState, k: StoredKhatm) {
  const kClaims = state.claims.filter((c) => c.khatm_id === k.id && c.state !== 'released');
  const participants = new Set(kClaims.map((c) => c.user_id)).size;

  if (k.type === 'count') {
    const target = k.target_count && k.target_count > 0 ? k.target_count : 1;
    const done = kClaims.filter((c) => c.state === 'done').reduce((acc, c) => acc + c.done, 0);
    const pledged = kClaims.reduce((acc, c) => acc + c.pledged, 0);
    return {
      progress: Math.min(1, done / target),
      done_count: done,
      pledged_count: pledged,
      participants,
      isComplete: done >= target
    };
  }

  const total = k.parts.length;
  const done = k.parts.filter((p) => p.status === 'done').length;
  const pledged = k.parts.filter((p) => p.status !== 'free').length;
  return {
    progress: total > 0 ? Math.min(1, done / total) : 0,
    done_count: done,
    pledged_count: pledged,
    participants,
    isComplete: total > 0 && done >= total
  };
}

function toApiError(code: string, message: string, status = 400): ApiError {
  return { code, message, status };
}

function shareUrl(id: string) {
  return `${window.location.origin}/?k=${encodeURIComponent(id)}`;
}

export const demoDb = {
  getStatsPublic(): PublicStats {
    const s = loadState();
    return {
      completed: s.khatms.filter((k) => k.status === 'completed').length,
      active: s.khatms.filter((k) => k.status === 'open').length,
      contributions: s.claims.filter((c) => c.state === 'done').length
    };
  },

  getTemplates(): Template[] {
    return DEMO_TEMPLATES;
  },

  getExplore(type = '', q = ''): Khatm[] {
    const s = loadState();
    const query = q.trim().toLowerCase();
    return s.khatms
      .filter((k) => {
        if (k.status !== 'open' || k.is_public === false) return false;
        if (type && k.type !== type) return false;
        if (query && !k.title.toLowerCase().includes(query) && !k.niyat.toLowerCase().includes(query)) return false;
        return true;
      })
      .sort((a, b) => b.created_at - a.created_at)
      .map((k) => {
        const sum = computeSummary(s, k);
        return {
          id: k.id,
          type: k.type,
          title: k.title,
          niyat: k.niyat,
          description: k.description,
          status: k.status,
          owner_id: k.owner_id,
          owner_name: k.owner_name,
          target_count: k.target_count,
          unit: k.unit,
          deadline: k.deadline,
          created_at: k.created_at,
          completed_at: k.completed_at,
          is_public: Boolean(k.is_public),
          progress: sum.progress,
          participants: sum.participants,
          done_count: sum.done_count,
          pledged_count: sum.pledged_count,
          share_url: shareUrl(k.id)
        };
      });
  },

  patchKhatm(id: string, payload: { title?: string; niyat?: string; description?: string; deadline?: number | null; is_public?: boolean }) {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === id);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);
    if (payload.title !== undefined) k.title = payload.title;
    if (payload.niyat !== undefined) k.niyat = payload.niyat;
    if (payload.description !== undefined) k.description = payload.description;
    if (payload.deadline !== undefined) k.deadline = payload.deadline;
    if (payload.is_public !== undefined) k.is_public = payload.is_public;
    saveState(s);
    return { ok: true };
  },

  getMe(): User {
    return DEMO_USER;
  },

  getMyClaims(): Claim[] {
    const s = loadState();
    return s.claims
      .filter((c) => c.user_id === DEMO_USER.id)
      .sort((a, b) => b.created_at - a.created_at)
      .map((c) => {
        const k = s.khatms.find((x) => x.id === c.khatm_id);
        const p = c.part_id ? k?.parts.find((x) => x.id === c.part_id) : undefined;
        return {
          id: c.id,
          khatm_id: c.khatm_id,
          part_id: c.part_id,
          pledged: c.pledged,
          done: c.done,
          state: c.state,
          created_at: c.created_at,
          done_at: c.done_at,
          khatm_title: k?.title,
          khatm_type: k?.type,
          khatm_status: k?.status,
          khatm_unit: k?.unit,
          khatm_deadline: k?.deadline,
          part_label: p?.label ?? null
        };
      });
  },

  getMyKhatms(): Khatm[] {
    const s = loadState();
    return s.khatms
      .sort((a, b) => b.created_at - a.created_at)
      .map((k) => {
        const sum = computeSummary(s, k);
        return {
          id: k.id,
          type: k.type,
          title: k.title,
          niyat: k.niyat,
          description: k.description,
          status: k.status,
          owner_id: k.owner_id,
          owner_name: k.owner_name,
          target_count: k.target_count,
          unit: k.unit,
          deadline: k.deadline,
          created_at: k.created_at,
          completed_at: k.completed_at,
          progress: sum.progress,
          participants: sum.participants,
          done_count: sum.done_count,
          pledged_count: sum.pledged_count,
          share_url: shareUrl(k.id)
        };
      });
  },

  createKhatm(payload: {
    template_id: string;
    title: string;
    niyat?: string;
    description?: string;
    deadline?: number | null;
    target_count?: number;
    unit?: string;
    parts_count?: number;
    is_public?: boolean;
  }): Khatm {
    const s = loadState();
    const tpl = DEMO_TEMPLATES.find((t) => t.id === payload.template_id);
    if (!tpl) throw toApiError('INVALID_TEMPLATE', 'قالب انتخاب‌شده یافت نشد.', 422);

    const id = randId('k_', 10);
    const now = nowSec();
    const unit = (payload.unit && payload.unit.trim()) || tpl.unit;
    const count =
      tpl.type === 'quran30'
        ? 30
        : tpl.type === 'custom_slots'
          ? Math.min(100, Math.max(2, payload.parts_count ?? tpl.target_count ?? 12))
          : Math.max(1, payload.target_count ?? tpl.target_count ?? 1000);

    const parts: Part[] =
      tpl.type === 'count'
        ? []
        : Array.from({ length: count }, (_, i) => ({
            id: now + i + 1,
            idx: i + 1,
            label: `${unit} ${toFa(i + 1)}`,
            status: 'free'
          }));

    const khatm: StoredKhatm = {
      id,
      owner_id: DEMO_USER.id,
      owner_name: DEMO_USER.first_name,
      type: tpl.type,
      title: payload.title,
      niyat: payload.niyat ?? '',
      description: payload.description ?? '',
      target_count: count,
      unit,
      deadline: payload.deadline ?? null,
      status: 'open',
      is_public: Boolean(payload.is_public),
      created_at: now,
      completed_at: null,
      parts,
      reminders: false
    };

    s.khatms.unshift(khatm);
    s.activity.unshift({
      khatm_id: id,
      user_name: DEMO_USER.first_name,
      kind: 'khatm_created',
      meta: { title: khatm.title },
      created_at: now
    });
    saveState(s);

    return {
      ...khatm,
      progress: 0,
      participants: 0,
      done_count: 0,
      pledged_count: 0,
      share_url: shareUrl(id)
    };
  },

  getKhatm(id: string): KhatmDetail {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === id);
    if (!k) throw toApiError('NOT_FOUND', 'این ختم پیدا نشد.', 404);

    const sum = computeSummary(s, k);
    const myClaim =
      s.claims
        .filter((c) => c.khatm_id === id && c.user_id === DEMO_USER.id && c.state !== 'released')
        .sort((a, b) => b.created_at - a.created_at)[0] ?? null;

    return {
      id: k.id,
      type: k.type,
      title: k.title,
      niyat: k.niyat,
      description: k.description,
      status: k.status,
      is_public: Boolean(k.is_public),
      owner_id: k.owner_id,
      owner_name: k.owner_name,
      target_count: k.target_count,
      unit: k.unit,
      deadline: k.deadline,
      created_at: k.created_at,
      completed_at: k.completed_at,
      progress: sum.progress,
      participants: sum.participants,
      done_count: sum.done_count,
      pledged_count: sum.pledged_count,
      share_url: shareUrl(k.id),
      parts: k.parts,
      my_claim: myClaim,
      reminder_enabled: k.reminders
    };
  },

  getActivity(id: string, limit = 20): ActivityItem[] {
    const s = loadState();
    return s.activity
      .filter((a) => a.khatm_id === id)
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, limit)
      .map(({ kind, user_name, meta, created_at }) => ({ kind, user_name, meta, created_at }));
  },

  createClaim(khatmId: string, payload: { part_id?: number; pledged?: number; confirm_now?: boolean }): Claim & { khatm_completed?: boolean } {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === khatmId);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);
    if (k.status !== 'open') throw toApiError('KHATM_CLOSED', 'این ختم بسته شده است.', 409);

    const now = nowSec();
    const id = randId('c_', 12);

    if (k.type === 'count') {
      const pledged = Math.max(1, Number(payload.pledged ?? 0));
      const confirmNow = Boolean(payload.confirm_now);
      const claim: StoredClaim = {
        id,
        khatm_id: khatmId,
        user_id: DEMO_USER.id,
        user_name: DEMO_USER.first_name,
        part_id: null,
        pledged,
        done: confirmNow ? pledged : 0,
        state: confirmNow ? 'done' : 'active',
        created_at: now,
        done_at: confirmNow ? now : null
      };
      s.claims.push(claim);
      s.activity.unshift({
        khatm_id: khatmId,
        user_name: DEMO_USER.first_name,
        kind: confirmNow ? 'claim_done' : 'claim_created',
        meta: confirmNow ? { done: pledged, unit: k.unit } : { pledged, unit: k.unit },
        created_at: now
      });
      let khatmCompleted = false;
      if (confirmNow) {
        const sum = computeSummary(s, k);
        if (sum.isComplete) {
          k.status = 'completed';
          k.completed_at = now;
          khatmCompleted = true;
        }
      }
      saveState(s);
      return { ...claim, khatm_completed: khatmCompleted };
    }

    const part = k.parts.find((p) => p.id === payload.part_id);
    if (!part) throw toApiError('NOT_FOUND', 'بخش انتخاب‌شده یافت نشد.', 404);
    if (part.status !== 'free') throw toApiError('PART_TAKEN', 'این بخش قبلاً برداشته شده است.', 409);

    part.status = 'claimed';
    part.claimer_id = DEMO_USER.id;
    part.claimer_name = DEMO_USER.first_name;
    part.claim_id = id;

    const claim: StoredClaim = {
      id,
      khatm_id: khatmId,
      user_id: DEMO_USER.id,
      user_name: DEMO_USER.first_name,
      part_id: part.id,
      pledged: 1,
      done: 0,
      state: 'active',
      created_at: now,
      done_at: null
    };
    s.claims.push(claim);
    s.activity.unshift({
      khatm_id: khatmId,
      user_name: DEMO_USER.first_name,
      kind: 'claim_created',
      meta: { label: part.label },
      created_at: now
    });
    saveState(s);
    return claim;
  },

  patchClaim(claimId: string, payload: { state: 'done' | 'released' | 'active'; done_count?: number }) {
    const s = loadState();
    const claim = s.claims.find((c) => c.id === claimId);
    if (!claim) throw toApiError('NOT_FOUND', 'سهم یافت نشد.', 404);
    const k = s.khatms.find((x) => x.id === claim.khatm_id);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);

    const now = nowSec();
    const part = claim.part_id ? k.parts.find((p) => p.id === claim.part_id) : undefined;
    let khatmCompleted = false;

    if (payload.state === 'released') {
      claim.state = 'released';
      claim.done = 0;
      if (part) {
        part.status = 'free';
        part.claimer_id = null;
        part.claimer_name = null;
        part.claim_id = null;
      }
      s.activity.unshift({
        khatm_id: k.id,
        user_name: DEMO_USER.first_name,
        kind: 'claim_released',
        meta: { label: part?.label ?? '' },
        created_at: now
      });
    } else if (payload.state === 'done') {
      claim.state = 'done';
      claim.done = k.type === 'count' ? (payload.done_count ?? claim.pledged) : 1;
      claim.done_at = now;
      if (part) part.status = 'done';
      s.activity.unshift({
        khatm_id: k.id,
        user_name: DEMO_USER.first_name,
        kind: 'claim_done',
        meta: { label: part?.label ?? '', done: claim.done },
        created_at: now
      });

      const sum = computeSummary(s, k);
      if (sum.isComplete) {
        k.status = 'completed';
        k.completed_at = now;
        khatmCompleted = true;
        s.activity.unshift({
          khatm_id: k.id,
          user_name: DEMO_USER.first_name,
          kind: 'khatm_completed',
          meta: { title: k.title },
          created_at: now
        });
      }
    } else {
      claim.state = 'active';
      claim.done = 0;
      claim.done_at = null;
      if (part) part.status = 'claimed';
      s.activity.unshift({
        khatm_id: k.id,
        user_name: DEMO_USER.first_name,
        kind: 'claim_reverted',
        meta: { label: part?.label ?? '' },
        created_at: now
      });
    }

    saveState(s);
    return { ok: true, state: payload.state, khatm_completed: khatmCompleted };
  },

  closeKhatm(id: string, status: 'closed' | 'cancelled' = 'closed') {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === id);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);
    k.status = status;
    k.completed_at = nowSec();
    s.activity.unshift({
      khatm_id: id,
      user_name: DEMO_USER.first_name,
      kind: 'khatm_closed',
      meta: { status },
      created_at: nowSec()
    });
    saveState(s);
    return { ok: true, status };
  },

  setReminder(khatmId: string, enabled: boolean) {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === khatmId);
    if (k) {
      k.reminders = enabled;
      saveState(s);
    }
    return { ok: true, enabled };
  },

  reset() {
    saveState(seedState());
  }
};
