import { z } from 'zod';

// Persian/English safety filter: forbid payment/card scams, inappropriate terms
const FORBIDDEN_PATTERNS: RegExp[] = [
  /شماره\s*کارت/i,
  /کارت\s*به\s*کارت/i,
  /شبا|IR\d{22,24}/i,
  /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/,
  /پرداخت|دونیت|کمک\s*مالی|واریز/i,
  /رمزارز|تتر|بیت‌?کوین|کریپتو/i,
  /تلگرام|واتساپ|اینستاگرام/i,
  /کازینو|شرط\s*بندی|قمار/i
];

export function hasForbiddenContent(text: string): boolean {
  if (!text) return false;
  return FORBIDDEN_PATTERNS.some((re) => re.test(text));
}

export function safeText(maxLen: number) {
  return z
    .string()
    .trim()
    .max(maxLen, `حداکثر ${maxLen} کاراکتر مجاز است`)
    .refine((val) => !hasForbiddenContent(val), {
      message: 'متن شامل عبارت غیرمجاز (مثل اطلاعات مالی یا تبلیغاتی) است'
    });
}

export const authEitaaSchema = z.object({
  initData: z.string().min(10, 'دادهٔ احراز هویت نامعتبر است').max(4096)
});

export const khatmCreateSchema = z.object({
  template_id: z.string().min(1).max(64),
  title: safeText(80).refine((v) => v.length >= 3, 'عنوان باید حداقل ۳ کاراکتر باشد'),
  niyat: safeText(120).optional().default(''),
  description: safeText(500).optional().default(''),
  deadline: z.number().int().positive().nullable().optional(),
  target_count: z.number().int().min(1).max(10000000).optional(),
  unit: safeText(20).optional(),
  parts_count: z.number().int().min(2).max(100).optional(),
  is_public: z.boolean().optional().default(false)
});

export const khatmPatchSchema = z.object({
  title: safeText(80).refine((v) => v.length >= 3, 'عنوان باید حداقل ۳ کاراکتر باشد').optional(),
  niyat: safeText(120).optional(),
  description: safeText(500).optional(),
  deadline: z.number().int().positive().nullable().optional(),
  is_public: z.boolean().optional()
});

export const khatmCloseSchema = z.object({
  status: z.enum(['closed', 'cancelled']).default('closed')
});

export const claimCreateSchema = z.object({
  part_id: z.number().int().positive().optional(),
  pledged: z.number().int().min(1).max(1000000).optional(),
  confirm_now: z.boolean().optional().default(false),
  niyabat_for: safeText(60).optional().default(''),
  niyat: safeText(80).optional().default('')
});

export const claimPatchSchema = z.object({
  state: z.enum(['done', 'released', 'active']),
  done_count: z.number().int().min(0).max(1000000).optional(),
  niyabat_for: safeText(60).optional(),
  niyat: safeText(80).optional(),
  next_name: safeText(60).optional()
});

export const zikrRoomCreateSchema = z.object({
  title: safeText(60).refine((v) => v.length >= 2, 'عنوان اتاق باید حداقل ۲ کاراکتر باشد'),
  target_count: z.number().int().min(1).max(100000).optional(),
  starts_at: z.number().int().positive().optional(),
  duration_min: z.number().int().min(5).max(24 * 60).optional()
});

export const zikrTickSchema = z.object({
  count: z.number().int().min(1).max(1000).optional().default(1)
});

export const recurringCreateSchema = z.object({
  template_id: z.string().min(1).max(64),
  title: safeText(80).refine((v) => v.length >= 3, 'عنوان باید حداقل ۳ کاراکتر باشد'),
  niyat: safeText(120).optional().default(''),
  description: safeText(500).optional().default(''),
  unit: safeText(20).optional().default(''),
  target_count: z.number().int().min(1).max(10000000).optional(),
  parts_count: z.number().int().min(2).max(100).optional(),
  is_public: z.boolean().optional().default(false),
  frequency: z.enum(['weekly_friday', 'daily', 'monthly'])
});

export const recurringPatchSchema = z.object({
  enabled: z.boolean()
});

export const memorialCreateSchema = z.object({
  name: safeText(50).refine((v) => v.length >= 2, 'نام باید حداقل ۲ کاراکتر باشد'),
  relation: safeText(30).optional().default(''),
  memorial_date: z.number().int().positive(),
  notify_enabled: z.boolean().optional().default(false)
});

export const memorialPatchSchema = z.object({
  name: safeText(50).refine((v) => v.length >= 2, 'نام باید حداقل ۲ کاراکتر باشد').optional(),
  relation: safeText(30).optional(),
  notify_enabled: z.boolean().optional()
});

export const reminderSchema = z.object({
  khatm_id: z.string().regex(/^k_[a-z0-9]{10}$/, 'شناسهٔ ختم نامعتبر است'),
  enabled: z.boolean()
});

export const reportSchema = z.object({
  khatm_id: z.string().regex(/^k_[a-z0-9]{10}$/, 'شناسهٔ ختم نامعتبر است'),
  reason: safeText(500).refine((v) => v.length >= 5, 'دلیل گزارش را کامل‌تر بنویسید؛ حداقل ۵ کاراکتر.')
});

export const khatmIdRegex = /^k_[a-z0-9]{10}$/;
export const zikrRoomIdRegex = /^z_[a-z0-9]{10}$/;
export const recurringIdRegex = /^rk_[a-z0-9]{10}$/;
export const memorialIdRegex = /^m_[a-z0-9]{10}$/;

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function generateId(prefix: string, length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `${prefix}${out}`;
}

export function generateToken(byteLen = 32): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}
