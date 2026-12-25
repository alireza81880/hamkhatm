import type { Occasion, RecurrenceFrequency } from '../../shared/temporal';

export type { Occasion, RecurrenceFrequency };

export interface ApiError {
  code: string;
  message: string;
  status: number;
}

export interface User {
  id: number;
  first_name: string;
  last_name: string;
  username: string;
  photo_url: string;
  allows_write: boolean;
}

export interface Template {
  id: string;
  type: 'quran30' | 'count' | 'custom_slots';
  title: string;
  unit: string;
  target_count: number | null;
  description: string;
}

export interface Part {
  id: number;
  idx: number;
  label: string;
  status: 'free' | 'claimed' | 'done';
  claimer_name?: string | null;
  claimer_id?: number | null;
  claim_id?: string | null;
  niyabat_for?: string;
  niyat?: string;
  amin_count?: number;
  amined?: boolean;
}

export interface Claim {
  id: string;
  khatm_id: string;
  part_id: number | null;
  pledged: number;
  done: number;
  state: 'active' | 'done' | 'released';
  created_at: number;
  done_at?: number | null;
  niyabat_for?: string;
  niyat?: string;
  amin_count?: number;
  next_name?: string;
  amined?: boolean;
  khatm_title?: string;
  khatm_type?: string;
  khatm_status?: string;
  khatm_unit?: string;
  khatm_deadline?: number | null;
  part_label?: string | null;
}

export interface Khatm {
  id: string;
  type: 'quran30' | 'count' | 'custom_slots';
  title: string;
  niyat: string;
  description: string;
  status: 'open' | 'completed' | 'closed' | 'cancelled';
  owner_id: number;
  owner_name?: string;
  target_count: number | null;
  unit: string;
  deadline: number | null;
  created_at: number;
  completed_at?: number | null;
  progress: number;
  is_public?: boolean;
  participants?: number;
  done_count?: number;
  pledged_count?: number;
  share_url: string;
}

export interface NiyatWallItem {
  claim_id: string;
  user_id: number;
  user_name: string;
  part_id: number | null;
  part_label: string | null;
  pledged: number;
  done: number;
  state: 'active' | 'done';
  niyabat_for: string;
  niyat: string;
  amin_count: number;
  amined: boolean;
  created_at: number;
  done_at: number | null;
}

export interface ChainItem {
  claim_id: string;
  user_id: number;
  user_name: string;
  part_label: string | null;
  next_name: string;
  done_at: number | null;
}

export interface KhatmDetail extends Khatm {
  parts: Part[];
  my_claim: Claim | null;
  reminder_enabled: boolean;
  niyat_wall?: NiyatWallItem[];
  chain?: ChainItem[];
}

export interface ActivityItem {
  kind: string;
  user_name: string;
  meta: Record<string, unknown>;
  created_at: number;
}

export interface PublicStats {
  completed: number;
  active: number;
  contributions: number;
}

export interface ZikrRoom {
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
  total_count: number;
  online_count: number;
  my_count: number;
  phase: 'upcoming' | 'live' | 'ended';
}

export interface RecurringKhatm {
  id: string;
  template_id: string;
  template_title?: string | null;
  template_type?: Template['type'] | null;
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

export interface Memorial {
  id: string;
  name: string;
  relation: string;
  memorial_date: number;
  anniv_jm: number;
  anniv_jd: number;
  notify_enabled: boolean;
  last_notified_jy?: number | null;
  created_at: number;
  anniversary_at: number;
}

export interface Recap {
  days: number;
  from: number;
  to: number;
  first_name: string;
  khatms_created: number;
  khatms_completed: number;
  claims_done: number;
  parts_done: number;
  count_total: number;
  by_unit: Array<{ unit: string; total: number }>;
  amins_given: number;
  amins_received: number;
  zikr_count: number;
  chain_passes: number;
  gifts_given: number;
}

import { demoDb } from './demo-db';

let sessionToken = '';
let isDemoMode = false;

export function setApiToken(token: string) {
  sessionToken = token;
  isDemoMode = false;
}

export function enableDemoMode() {
  isDemoMode = true;
}

export function isUsingDemoMode() {
  return isDemoMode;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined)
  };
  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err: ApiError = {
      code: String(data.code ?? 'ERROR'),
      message: String(data.message ?? 'ارتباط با سرور برقرار نشد. اتصال را بررسی کنید و دوباره تلاش کنید.'),
      status: res.status
    };
    throw err;
  }
  return data as T;
}

export const api = {
  authEitaa: (initData: string) =>
    request<{ token: string; expires_at: number; start_param: string | null; user: User }>('/auth/eitaa', {
      method: 'POST',
      body: JSON.stringify({ initData })
    }),
  getStatsPublic: () => (isDemoMode ? Promise.resolve(demoDb.getStatsPublic()) : request<PublicStats>('/stats/public')),
  getTemplates: () => (isDemoMode ? Promise.resolve(demoDb.getTemplates()) : request<Template[]>('/templates')),
  getOccasions: () =>
    isDemoMode ? Promise.resolve(demoDb.getOccasions()) : request<Occasion[]>('/occasions'),
  getExplore: (type = '', q = '') =>
    isDemoMode
      ? Promise.resolve(demoDb.getExplore(type, q))
      : request<Khatm[]>(`/explore?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`),
  getMe: () => (isDemoMode ? Promise.resolve(demoDb.getMe()) : request<User>('/me')),
  getMyClaims: () => (isDemoMode ? Promise.resolve(demoDb.getMyClaims()) : request<Claim[]>('/me/claims')),
  getMyKhatms: () => (isDemoMode ? Promise.resolve(demoDb.getMyKhatms()) : request<Khatm[]>('/me/khatms')),
  getRecap: (days = 30) =>
    isDemoMode ? Promise.resolve(demoDb.getRecap(days)) : request<Recap>(`/me/recap?days=${days}`),
  createKhatm: (payload: {
    template_id: string;
    title: string;
    niyat?: string;
    description?: string;
    deadline?: number | null;
    target_count?: number;
    unit?: string;
    parts_count?: number;
    is_public?: boolean;
  }) =>
    isDemoMode
      ? Promise.resolve(demoDb.createKhatm(payload))
      : request<Khatm>('/khatms', { method: 'POST', body: JSON.stringify(payload) }),
  getKhatm: (id: string) =>
    isDemoMode ? Promise.resolve(demoDb.getKhatm(id)) : request<KhatmDetail>(`/khatms/${encodeURIComponent(id)}`),
  patchKhatm: (id: string, payload: { title?: string; niyat?: string; description?: string; deadline?: number | null; is_public?: boolean }) =>
    isDemoMode
      ? Promise.resolve(demoDb.patchKhatm(id, payload))
      : request<{ ok: boolean }>(`/khatms/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  closeKhatm: (id: string, status: 'closed' | 'cancelled' = 'closed') =>
    isDemoMode
      ? Promise.resolve(demoDb.closeKhatm(id, status))
      : request<{ ok: boolean; status: string }>(`/khatms/${encodeURIComponent(id)}/close`, {
          method: 'POST',
          body: JSON.stringify({ status })
        }),
  getActivity: (id: string, limit = 20) =>
    isDemoMode
      ? Promise.resolve(demoDb.getActivity(id, limit))
      : request<ActivityItem[]>(`/khatms/${encodeURIComponent(id)}/activity?limit=${limit}`),
  createClaim: (
    khatmId: string,
    payload: { part_id?: number; pledged?: number; confirm_now?: boolean; niyabat_for?: string; niyat?: string }
  ) =>
    isDemoMode
      ? Promise.resolve(demoDb.createClaim(khatmId, payload))
      : request<Claim & { khatm_completed?: boolean }>(`/khatms/${encodeURIComponent(khatmId)}/claims`, {
          method: 'POST',
          body: JSON.stringify(payload)
        }),
  patchClaim: (
    claimId: string,
    payload: {
      state: 'done' | 'released' | 'active';
      done_count?: number;
      niyabat_for?: string;
      niyat?: string;
      next_name?: string;
    }
  ) =>
    isDemoMode
      ? Promise.resolve(demoDb.patchClaim(claimId, payload))
      : request<{ ok: boolean; state: string; khatm_completed: boolean; next_name?: string }>(
          `/claims/${encodeURIComponent(claimId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload)
          }
        ),
  aminClaim: (claimId: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.aminClaim(claimId))
      : request<{ ok: boolean; amin_count: number; amined: boolean; already: boolean }>(
          `/claims/${encodeURIComponent(claimId)}/amin`,
          { method: 'POST' }
        ),
  getZikrRooms: (khatmId: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.getZikrRooms(khatmId))
      : request<ZikrRoom[]>(`/khatms/${encodeURIComponent(khatmId)}/zikr-rooms`),
  createZikrRoom: (
    khatmId: string,
    payload: { title: string; target_count?: number; starts_at?: number; duration_min?: number }
  ) =>
    isDemoMode
      ? Promise.resolve(demoDb.createZikrRoom(khatmId, payload))
      : request<ZikrRoom>(`/khatms/${encodeURIComponent(khatmId)}/zikr-rooms`, {
          method: 'POST',
          body: JSON.stringify(payload)
        }),
  getZikrRoom: (roomId: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.getZikrRoom(roomId))
      : request<ZikrRoom>(`/zikr-rooms/${encodeURIComponent(roomId)}`),
  zikrTick: (roomId: string, count = 1) =>
    isDemoMode
      ? Promise.resolve(demoDb.zikrTick(roomId, count))
      : request<ZikrRoom>(`/zikr-rooms/${encodeURIComponent(roomId)}/zikr`, {
          method: 'POST',
          body: JSON.stringify({ count })
        }),
  endZikrRoom: (roomId: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.endZikrRoom(roomId))
      : request<ZikrRoom>(`/zikr-rooms/${encodeURIComponent(roomId)}/end`, { method: 'POST' }),
  getRecurring: () => (isDemoMode ? Promise.resolve(demoDb.getRecurring()) : request<RecurringKhatm[]>('/recurring')),
  createRecurring: (payload: {
    template_id: string;
    title: string;
    niyat?: string;
    description?: string;
    unit?: string;
    target_count?: number;
    parts_count?: number;
    is_public?: boolean;
    frequency: RecurrenceFrequency;
  }) =>
    isDemoMode
      ? Promise.resolve(demoDb.createRecurring(payload))
      : request<RecurringKhatm>('/recurring', { method: 'POST', body: JSON.stringify(payload) }),
  patchRecurring: (id: string, payload: { enabled: boolean }) =>
    isDemoMode
      ? Promise.resolve(demoDb.patchRecurring(id, payload))
      : request<{ ok: boolean; enabled: boolean; next_run_at: number }>(`/recurring/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        }),
  deleteRecurring: (id: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.deleteRecurring(id))
      : request<{ ok: boolean }>(`/recurring/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getMemorials: () => (isDemoMode ? Promise.resolve(demoDb.getMemorials()) : request<Memorial[]>('/memorials')),
  createMemorial: (payload: { name: string; relation?: string; memorial_date: number; notify_enabled?: boolean }) =>
    isDemoMode
      ? Promise.resolve(demoDb.createMemorial(payload))
      : request<Memorial>('/memorials', { method: 'POST', body: JSON.stringify(payload) }),
  patchMemorial: (id: string, payload: { name?: string; relation?: string; notify_enabled?: boolean }) =>
    isDemoMode
      ? Promise.resolve(demoDb.patchMemorial(id, payload))
      : request<{ ok: boolean }>(`/memorials/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMemorial: (id: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.deleteMemorial(id))
      : request<{ ok: boolean }>(`/memorials/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createMemorialKhatm: (id: string) =>
    isDemoMode
      ? Promise.resolve(demoDb.createMemorialKhatm(id))
      : request<Khatm>(`/memorials/${encodeURIComponent(id)}/khatm`, { method: 'POST' }),
  setReminder: (khatmId: string, enabled: boolean) =>
    isDemoMode
      ? Promise.resolve(demoDb.setReminder(khatmId, enabled))
      : request<{ ok: boolean; enabled: boolean }>('/reminders', {
          method: 'POST',
          body: JSON.stringify({ khatm_id: khatmId, enabled })
        }),
  submitReport: (khatmId: string, reason: string) =>
    isDemoMode
      ? Promise.resolve({ ok: true })
      : request<{ ok: boolean }>('/reports', {
          method: 'POST',
          body: JSON.stringify({ khatm_id: khatmId, reason })
        })
};
