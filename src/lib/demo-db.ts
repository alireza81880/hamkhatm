import type {
  User,
  Template,
  Khatm,
  KhatmDetail,
  Claim,
  ActivityItem,
  PublicStats,
  Part,
  ApiError,
  NiyatWallItem,
  ChainItem,
  Occasion,
  RecurrenceFrequency,
  ZikrRoom,
  RecurringKhatm,
  Memorial,
  Recap
} from './api';
import {
  getUpcomingOccasions,
  nextRecurringRun,
  nextAnniversary,
  gregorianToJalali
} from '../../shared/temporal';

const STORAGE_KEY = 'hamkhatm_local_state_v2';
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const toFa = (n: number) => String(n).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
const nowSec = () => Math.floor(Date.now() / 1000);
const ONLINE_WINDOW_SEC = 30;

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
  first_name: 'دوست گرامی',
  last_name: '',
  username: '',
  photo_url: '',
  allows_write: false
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
  niyabat_for: string;
  niyat: string;
  amin_count: number;
  next_name: string;
}

interface StoredActivity {
  khatm_id: string;
  user_name: string;
  kind: string;
  meta: Record<string, unknown>;
  created_at: number;
}

interface StoredAmin {
  claim_id: string;
  user_id: number;
  created_at: number;
}

interface StoredZikrRoom {
  id: string;
  khatm_id: string;
  title: string;
  unit: string;
  target_count: number;
  starts_at: number;
  ends_at: number;
  created_by: number;
  status: 'open' | 'ended';
  created_at: number;
}

interface StoredZikrParticipant {
  room_id: string;
  user_id: number;
  count: number;
  last_at: number;
}

interface StoredRecurring {
  id: string;
  template_id: string;
  title: string;
  niyat: string;
  description: string;
  unit: string;
  target_count: number | null;
  parts_count: number | null;
  is_public: boolean;
  frequency: RecurrenceFrequency;
  next_run_at: number;
  last_run_at: number | null;
  last_khatm_id: string | null;
  enabled: boolean;
  created_at: number;
}

interface StoredMemorial {
  id: string;
  name: string;
  relation: string;
  memorial_date: number;
  anniv_jy: number;
  anniv_jm: number;
  anniv_jd: number;
  notify_enabled: boolean;
  last_notified_jy: number | null;
  created_at: number;
}

interface LocalState {
  khatms: StoredKhatm[];
  claims: StoredClaim[];
  activity: StoredActivity[];
  amins: StoredAmin[];
  zikr_rooms: StoredZikrRoom[];
  zikr_participants: StoredZikrParticipant[];
  recurring: StoredRecurring[];
  memorials: StoredMemorial[];
}

function seedState(): LocalState {
  return {
    khatms: [],
    claims: [],
    activity: [],
    amins: [],
    zikr_rooms: [],
    zikr_participants: [],
    recurring: [],
    memorials: []
  };
}

function normalizeState(raw: Partial<LocalState>): LocalState {
  const base = seedState();
  return {
    khatms: Array.isArray(raw.khatms) ? raw.khatms : base.khatms,
    claims: (Array.isArray(raw.claims) ? raw.claims : base.claims).map((c) => ({
      ...c,
      niyabat_for: c.niyabat_for ?? '',
      niyat: c.niyat ?? '',
      amin_count: c.amin_count ?? 0,
      next_name: c.next_name ?? ''
    })),
    activity: Array.isArray(raw.activity) ? raw.activity : base.activity,
    amins: Array.isArray(raw.amins) ? raw.amins : base.amins,
    zikr_rooms: Array.isArray(raw.zikr_rooms) ? raw.zikr_rooms : base.zikr_rooms,
    zikr_participants: Array.isArray(raw.zikr_participants) ? raw.zikr_participants : base.zikr_participants,
    recurring: Array.isArray(raw.recurring) ? raw.recurring : base.recurring,
    memorials: Array.isArray(raw.memorials) ? raw.memorials : base.memorials
  };
}

function loadState(): LocalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeState(JSON.parse(raw) as Partial<LocalState>);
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

function hasAmin(state: LocalState, claimId: string, userId: number) {
  return state.amins.some((a) => a.claim_id === claimId && a.user_id === userId);
}

function cleanMeta(payload: { niyabat_for?: string; niyat?: string }) {
  return {
    niyabat_for: (payload.niyabat_for ?? '').trim().slice(0, 60),
    niyat: (payload.niyat ?? '').trim().slice(0, 80)
  };
}

const demo = {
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

  getOccasions(): Occasion[] {
    return getUpcomingOccasions(nowSec(), 120);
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
          niyabat_for: c.niyabat_for,
          niyat: c.niyat,
          amin_count: c.amin_count,
          next_name: c.next_name,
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

  getRecap(days = 30): Recap {
    const s = loadState();
    const now = nowSec();
    const from = now - days * 86400;
    const doneClaims = s.claims.filter(
      (c) => c.user_id === DEMO_USER.id && c.state === 'done' && (c.done_at ?? c.created_at) >= from
    );
    const unitMap = new Map<string, number>();
    let partsDone = 0;
    let countTotal = 0;
    let chainPasses = 0;
    let giftsGiven = 0;

    for (const c of doneClaims) {
      const k = s.khatms.find((x) => x.id === c.khatm_id);
      const unit = k?.unit ?? 'ذکر';
      if (k?.type === 'count') {
        countTotal += c.done;
        unitMap.set(unit, (unitMap.get(unit) ?? 0) + c.done);
      } else if (c.part_id !== null) {
        partsDone += 1;
        unitMap.set(unit, (unitMap.get(unit) ?? 0) + 1);
      }
      if (c.next_name) chainPasses += 1;
      if (c.niyabat_for) giftsGiven += 1;
    }

    const aminsReceived = s.claims
      .filter((c) => c.user_id === DEMO_USER.id && (c.done_at ?? c.created_at) >= from)
      .reduce((acc, c) => acc + (c.amin_count ?? 0), 0);

    const zikrCount = s.zikr_participants
      .filter((p) => p.user_id === DEMO_USER.id && p.last_at >= from)
      .reduce((acc, p) => acc + p.count, 0);

    return {
      days,
      from,
      to: now,
      first_name: DEMO_USER.first_name,
      khatms_created: s.khatms.filter((k) => k.created_at >= from).length,
      khatms_completed: s.khatms.filter((k) => k.status === 'completed' && (k.completed_at ?? k.created_at) >= from).length,
      claims_done: doneClaims.length,
      parts_done: partsDone,
      count_total: countTotal,
      by_unit: Array.from(unitMap.entries()).map(([unit, total]) => ({ unit, total })),
      amins_given: s.amins.filter((a) => a.user_id === DEMO_USER.id && a.created_at >= from).length,
      amins_received: aminsReceived,
      zikr_count: zikrCount,
      chain_passes: chainPasses,
      gifts_given: giftsGiven
    };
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
            id: now * 1000 + i + 1,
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
    const myClaimRaw =
      s.claims
        .filter((c) => c.khatm_id === id && c.user_id === DEMO_USER.id && c.state !== 'released')
        .sort((a, b) => b.created_at - a.created_at)[0] ?? null;
    const myClaim: Claim | null = myClaimRaw
      ? { ...myClaimRaw, amined: hasAmin(s, myClaimRaw.id, DEMO_USER.id) }
      : null;

    const parts: Part[] = k.parts.map((p) => {
      const claim = p.claim_id ? s.claims.find((c) => c.id === p.claim_id) : undefined;
      return {
        ...p,
        niyabat_for: claim?.niyabat_for ?? '',
        niyat: claim?.niyat ?? '',
        amin_count: claim?.amin_count ?? 0,
        amined: claim ? hasAmin(s, claim.id, DEMO_USER.id) : false
      };
    });

    const niyatWall: NiyatWallItem[] = s.claims
      .filter((c) => c.khatm_id === id && c.state !== 'released')
      .sort((a, b) => (b.done_at ?? b.created_at) - (a.done_at ?? a.created_at))
      .slice(0, 60)
      .map((c) => {
        const part = c.part_id ? k.parts.find((p) => p.id === c.part_id) : undefined;
        return {
          claim_id: c.id,
          user_id: c.user_id,
          user_name: c.user_name,
          part_id: c.part_id,
          part_label: part?.label ?? null,
          pledged: c.pledged,
          done: c.done,
          state: c.state === 'done' ? 'done' : 'active',
          niyabat_for: c.niyabat_for,
          niyat: c.niyat,
          amin_count: c.amin_count,
          amined: hasAmin(s, c.id, DEMO_USER.id),
          created_at: c.created_at,
          done_at: c.done_at
        };
      });

    const chain: ChainItem[] = s.claims
      .filter((c) => c.khatm_id === id && c.state === 'done' && c.next_name)
      .sort((a, b) => (a.done_at ?? a.created_at) - (b.done_at ?? b.created_at))
      .map((c) => ({
        claim_id: c.id,
        user_id: c.user_id,
        user_name: c.user_name,
        part_label: c.part_id ? (k.parts.find((p) => p.id === c.part_id)?.label ?? null) : null,
        next_name: c.next_name,
        done_at: c.done_at
      }));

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
      parts,
      my_claim: myClaim,
      reminder_enabled: k.reminders,
      niyat_wall: niyatWall,
      chain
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

  createClaim(
    khatmId: string,
    payload: { part_id?: number; pledged?: number; confirm_now?: boolean; niyabat_for?: string; niyat?: string }
  ): Claim & { khatm_completed?: boolean } {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === khatmId);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);
    if (k.status !== 'open') throw toApiError('KHATM_CLOSED', 'این ختم بسته شده است.', 409);

    const now = nowSec();
    const id = randId('c_', 12);
    const meta = cleanMeta(payload);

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
        done_at: confirmNow ? now : null,
        ...meta,
        amin_count: 0,
        next_name: ''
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
    part.niyabat_for = meta.niyabat_for;
    part.niyat = meta.niyat;
    part.amin_count = 0;
    part.amined = false;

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
      done_at: null,
      ...meta,
      amin_count: 0,
      next_name: ''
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

  patchClaim(
    claimId: string,
    payload: { state: 'done' | 'released' | 'active'; done_count?: number; niyabat_for?: string; niyat?: string; next_name?: string }
  ) {
    const s = loadState();
    const claim = s.claims.find((c) => c.id === claimId);
    if (!claim) throw toApiError('NOT_FOUND', 'سهم یافت نشد.', 404);
    const k = s.khatms.find((x) => x.id === claim.khatm_id);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);

    const now = nowSec();
    const part = claim.part_id ? k.parts.find((p) => p.id === claim.part_id) : undefined;
    let khatmCompleted = false;

    if (payload.niyabat_for !== undefined) {
      claim.niyabat_for = payload.niyabat_for.trim().slice(0, 60);
      if (part) part.niyabat_for = claim.niyabat_for;
    }
    if (payload.niyat !== undefined) {
      claim.niyat = payload.niyat.trim().slice(0, 80);
      if (part) part.niyat = claim.niyat;
    }
    if (payload.next_name !== undefined) {
      claim.next_name = payload.next_name.trim().slice(0, 60);
    }

    if (payload.state === 'released') {
      claim.state = 'released';
      claim.done = 0;
      if (part) {
        part.status = 'free';
        part.claimer_id = null;
        part.claimer_name = null;
        part.claim_id = null;
        part.niyabat_for = '';
        part.niyat = '';
        part.amin_count = 0;
        part.amined = false;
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
      if (claim.next_name) {
        s.activity.unshift({
          khatm_id: k.id,
          user_name: DEMO_USER.first_name,
          kind: 'chain_passed',
          meta: { label: part?.label ?? '', next_name: claim.next_name, claim_id: claim.id },
          created_at: now
        });
      }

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
    return { ok: true, state: payload.state, khatm_completed: khatmCompleted, next_name: claim.next_name };
  },

  aminClaim(claimId: string) {
    const s = loadState();
    const claim = s.claims.find((c) => c.id === claimId);
    if (!claim) throw toApiError('NOT_FOUND', 'سهم یافت نشد.', 404);
    if (claim.state === 'released') throw toApiError('CLAIM_RELEASED', 'این سهم رها شده است.', 409);

    const already = hasAmin(s, claimId, DEMO_USER.id);
    if (!already) {
      s.amins.push({ claim_id: claimId, user_id: DEMO_USER.id, created_at: nowSec() });
      claim.amin_count += 1;
      const k = s.khatms.find((x) => x.id === claim.khatm_id);
      const part = claim.part_id ? k?.parts.find((p) => p.id === claim.part_id) : undefined;
      if (part) part.amin_count = claim.amin_count;
      saveState(s);
    }
    return { ok: true, amin_count: claim.amin_count, amined: true, already };
  },

  getZikrRooms(khatmId: string): ZikrRoom[] {
    const s = loadState();
    return s.zikr_rooms
      .filter((r) => r.khatm_id === khatmId)
      .sort((a, b) => b.starts_at - a.starts_at)
      .slice(0, 10)
      .map((r) => summarizeZikr(s, r, nowSec()));
  },

  createZikrRoom(
    khatmId: string,
    payload: { title: string; target_count?: number; starts_at?: number; duration_min?: number }
  ): ZikrRoom {
    const s = loadState();
    const k = s.khatms.find((x) => x.id === khatmId);
    if (!k) throw toApiError('NOT_FOUND', 'ختم یافت نشد.', 404);
    const now = nowSec();
    const startsAt = payload.starts_at && payload.starts_at > now - 300 ? payload.starts_at : now;
    const room: StoredZikrRoom = {
      id: randId('z_', 10),
      khatm_id: khatmId,
      title: payload.title.trim().slice(0, 60),
      unit: k.type === 'count' ? k.unit || 'ذکر' : 'ذکر',
      target_count: Math.max(1, Number(payload.target_count ?? 100)),
      starts_at: startsAt,
      ends_at: startsAt + Math.max(5, Number(payload.duration_min ?? 60)) * 60,
      created_by: DEMO_USER.id,
      status: 'open',
      created_at: now
    };
    s.zikr_rooms.push(room);
    saveState(s);
    return summarizeZikr(s, room, now);
  },

  getZikrRoom(roomId: string): ZikrRoom {
    const s = loadState();
    const room = s.zikr_rooms.find((r) => r.id === roomId);
    if (!room) throw toApiError('NOT_FOUND', 'اتاق ذکر یافت نشد.', 404);
    return summarizeZikr(s, room, nowSec());
  },

  zikrTick(roomId: string, count = 1): ZikrRoom {
    const s = loadState();
    const room = s.zikr_rooms.find((r) => r.id === roomId);
    if (!room) throw toApiError('NOT_FOUND', 'اتاق ذکر یافت نشد.', 404);
    const now = nowSec();
    const summary = summarizeZikr(s, room, now);
    if (summary.phase !== 'live') throw toApiError('ROOM_NOT_LIVE', 'این اتاق ذکر الان فعال نیست.', 409);
    const amount = Math.max(1, Math.min(1000, Math.floor(count)));
    const existing = s.zikr_participants.find((p) => p.room_id === roomId && p.user_id === DEMO_USER.id);
    if (existing) {
      existing.count += amount;
      existing.last_at = now;
    } else {
      s.zikr_participants.push({ room_id: roomId, user_id: DEMO_USER.id, count: amount, last_at: now });
    }
    saveState(s);
    return summarizeZikr(s, room, now);
  },

  endZikrRoom(roomId: string): ZikrRoom {
    const s = loadState();
    const room = s.zikr_rooms.find((r) => r.id === roomId);
    if (!room) throw toApiError('NOT_FOUND', 'اتاق ذکر یافت نشد.', 404);
    if (room.created_by !== DEMO_USER.id) throw toApiError('FORBIDDEN', 'فقط سازندهٔ اتاق می‌تواند آن را پایان دهد.', 403);
    const now = nowSec();
    room.status = 'ended';
    room.ends_at = Math.min(room.ends_at, now);
    saveState(s);
    return summarizeZikr(s, room, now);
  },

  getRecurring(): RecurringKhatm[] {
    const s = loadState();
    return s.recurring
      .sort((a, b) => b.created_at - a.created_at)
      .map((r) => mapRecurring(r));
  },

  createRecurring(payload: {
    template_id: string;
    title: string;
    niyat?: string;
    description?: string;
    unit?: string;
    target_count?: number;
    parts_count?: number;
    is_public?: boolean;
    frequency: RecurrenceFrequency;
  }): RecurringKhatm {
    const tpl = DEMO_TEMPLATES.find((t) => t.id === payload.template_id);
    if (!tpl) throw toApiError('INVALID_TEMPLATE', 'قالب انتخاب‌شده یافت نشد.', 422);
    const s = loadState();
    const now = nowSec();
    const row: StoredRecurring = {
      id: randId('rk_', 10),
      template_id: payload.template_id,
      title: payload.title,
      niyat: payload.niyat ?? '',
      description: payload.description ?? '',
      unit: payload.unit || tpl.unit,
      target_count: payload.target_count ?? null,
      parts_count: payload.parts_count ?? null,
      is_public: Boolean(payload.is_public),
      frequency: payload.frequency,
      next_run_at: nextRecurringRun(payload.frequency, now),
      last_run_at: null,
      last_khatm_id: null,
      enabled: true,
      created_at: now
    };
    s.recurring.push(row);
    saveState(s);
    return mapRecurring(row);
  },

  patchRecurring(id: string, payload: { enabled: boolean }) {
    const s = loadState();
    const row = s.recurring.find((r) => r.id === id);
    if (!row) throw toApiError('NOT_FOUND', 'ختم تکرارشونده یافت نشد.', 404);
    const now = nowSec();
    row.enabled = payload.enabled;
    if (payload.enabled && row.next_run_at <= now) row.next_run_at = nextRecurringRun(row.frequency, now);
    saveState(s);
    return { ok: true, enabled: row.enabled, next_run_at: row.next_run_at };
  },

  deleteRecurring(id: string) {
    const s = loadState();
    s.recurring = s.recurring.filter((r) => r.id !== id);
    saveState(s);
    return { ok: true };
  },

  getMemorials(): Memorial[] {
    const s = loadState();
    const now = nowSec();
    return s.memorials
      .sort((a, b) => b.created_at - a.created_at)
      .map((m) => mapMemorial(m, now));
  },

  createMemorial(payload: { name: string; relation?: string; memorial_date: number; notify_enabled?: boolean }): Memorial {
    const s = loadState();
    const d = new Date(payload.memorial_date * 1000);
    const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const row: StoredMemorial = {
      id: randId('m_', 10),
      name: payload.name.trim().slice(0, 50),
      relation: (payload.relation ?? '').trim().slice(0, 30),
      memorial_date: payload.memorial_date,
      anniv_jy: j.jy,
      anniv_jm: j.jm,
      anniv_jd: j.jd,
      notify_enabled: Boolean(payload.notify_enabled),
      last_notified_jy: null,
      created_at: nowSec()
    };
    s.memorials.push(row);
    saveState(s);
    return mapMemorial(row, nowSec());
  },

  patchMemorial(id: string, payload: { name?: string; relation?: string; notify_enabled?: boolean }) {
    const s = loadState();
    const row = s.memorials.find((m) => m.id === id);
    if (!row) throw toApiError('NOT_FOUND', 'یادبود یافت نشد.', 404);
    if (payload.name !== undefined) row.name = payload.name.trim().slice(0, 50);
    if (payload.relation !== undefined) row.relation = payload.relation.trim().slice(0, 30);
    if (payload.notify_enabled !== undefined) row.notify_enabled = payload.notify_enabled;
    saveState(s);
    return { ok: true };
  },

  deleteMemorial(id: string) {
    const s = loadState();
    s.memorials = s.memorials.filter((m) => m.id !== id);
    saveState(s);
    return { ok: true };
  },

  createMemorialKhatm(id: string): Khatm {
    const s = loadState();
    const row = s.memorials.find((m) => m.id === id);
    if (!row) throw toApiError('NOT_FOUND', 'یادبود یافت نشد.', 404);
    return demo.createKhatm({
      template_id: 'tpl_quran30',
      title: `یادبود ${row.name}`.slice(0, 80),
      niyat: `شادی روح ${row.name}${row.relation ? ` (${row.relation})` : ''}`.slice(0, 120),
      description: 'ختم قرآن یادبود؛ به نیابت از عزیز از دست رفته.',
      is_public: false
    });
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

function summarizeZikr(s: LocalState, room: StoredZikrRoom, now: number): ZikrRoom {
  const participants = s.zikr_participants.filter((p) => p.room_id === room.id);
  const total = participants.reduce((acc, p) => acc + p.count, 0);
  const online = participants.filter((p) => p.last_at >= now - ONLINE_WINDOW_SEC).length;
  const mine = participants.find((p) => p.user_id === DEMO_USER.id);
  const phase: ZikrRoom['phase'] =
    room.status === 'ended' || room.ends_at <= now ? 'ended' : now < room.starts_at ? 'upcoming' : 'live';
  return {
    id: room.id,
    khatm_id: room.khatm_id,
    title: room.title,
    unit: room.unit,
    target_count: room.target_count,
    starts_at: room.starts_at,
    ends_at: room.ends_at,
    created_by: room.created_by,
    status: room.status,
    created_at: room.created_at,
    total_count: total,
    online_count: online,
    my_count: mine?.count ?? 0,
    phase
  };
}

function mapRecurring(r: StoredRecurring): RecurringKhatm {
  const tpl = DEMO_TEMPLATES.find((t) => t.id === r.template_id);
  return {
    ...r,
    template_title: tpl?.title ?? null,
    template_type: tpl?.type ?? null
  };
}

function mapMemorial(m: StoredMemorial, now: number): Memorial {
  return {
    id: m.id,
    name: m.name,
    relation: m.relation,
    memorial_date: m.memorial_date,
    anniv_jm: m.anniv_jm,
    anniv_jd: m.anniv_jd,
    notify_enabled: m.notify_enabled,
    last_notified_jy: m.last_notified_jy,
    created_at: m.created_at,
    anniversary_at: nextAnniversary(m.anniv_jm, m.anniv_jd, now)
  };
}

export const demoDb = demo;
