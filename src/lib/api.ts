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

export interface KhatmDetail extends Khatm {
  parts: Part[];
  my_claim: Claim | null;
  reminder_enabled: boolean;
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
      message: String(data.message ?? 'خطایی در ارتباط با سرور رخ داد.'),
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
  getExplore: (type = '', q = '') =>
    isDemoMode
      ? Promise.resolve(demoDb.getExplore(type, q))
      : request<Khatm[]>(`/explore?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`),
  getMe: () => (isDemoMode ? Promise.resolve(demoDb.getMe()) : request<User>('/me')),
  getMyClaims: () => (isDemoMode ? Promise.resolve(demoDb.getMyClaims()) : request<Claim[]>('/me/claims')),
  getMyKhatms: () => (isDemoMode ? Promise.resolve(demoDb.getMyKhatms()) : request<Khatm[]>('/me/khatms')),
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
  createClaim: (khatmId: string, payload: { part_id?: number; pledged?: number; confirm_now?: boolean }) =>
    isDemoMode
      ? Promise.resolve(demoDb.createClaim(khatmId, payload))
      : request<Claim & { khatm_completed?: boolean }>(`/khatms/${encodeURIComponent(khatmId)}/claims`, {
          method: 'POST',
          body: JSON.stringify(payload)
        }),
  patchClaim: (claimId: string, payload: { state: 'done' | 'released' | 'active'; done_count?: number }) =>
    isDemoMode
      ? Promise.resolve(demoDb.patchClaim(claimId, payload))
      : request<{ ok: boolean; state: string; khatm_completed: boolean }>(`/claims/${encodeURIComponent(claimId)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        }),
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
