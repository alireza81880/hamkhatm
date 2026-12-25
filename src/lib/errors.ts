import type { ApiError } from './api';

/**
 * Friendly copy for every error code the API can return (see worker/index.ts).
 * Keeps raw server/network messages off the screen, per ux-writing.json.
 */
const ERROR_COPY: Record<string, string> = {
  UNAUTHORIZED: 'نشست شما منقضی شد. برنامه را از ایتا دوباره باز کنید.',
  INVALID_INIT_DATA: 'ورود از ایتا کامل نشد. برنامه را از ایتا دوباره باز کنید.',
  INVALID_SIGNATURE: 'ورود از ایتا منقضی شد. برنامه را از ایتا دوباره باز کنید.',
  RATE_LIMITED: 'درخواست‌ها زیاد شد. کمی صبر کنید و دوباره تلاش کنید.',
  NOT_FOUND: 'مورد درخواستی پیدا نشد یا حذف شده است.',
  FORBIDDEN: 'اجازهٔ این کار را ندارید.',
  VALIDATION_ERROR: 'اطلاعات کامل نیست. فیلدها را بررسی کنید و دوباره بفرستید.',
  INVALID_TEMPLATE: 'قالب انتخاب‌شده در دسترس نیست. قالب دیگری انتخاب کنید.',
  KHATM_CLOSED: 'این ختم بسته شده و تغییر نمی‌پذیرد.',
  KHATM_LOCKED: 'این ختم کامل شده و قفل است.',
  PART_TAKEN: 'این سهم همین حالا توسط نفر دیگری برداشته شد.',
  ROOM_NOT_LIVE: 'اتاق ذکر الان فعال نیست.',
  CLAIM_RELEASED: 'این سهم آزاد شده است.',
  SERVER_CONFIG_ERROR: 'سرویس موقتاً در دسترس نیست. کمی بعد دوباره تلاش کنید.',
  INTERNAL_ERROR: 'مشکلی در سرور پیش آمد. کمی بعد دوباره تلاش کنید.'
};

function isReadablePersian(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text) && text.length <= 140 && !/(error|failed|exception|undefined|null)/i.test(text);
}

/**
 * Maps an unknown error to the shortest clear Persian sentence.
 * Known API codes use ERROR_COPY, custom Persian API messages pass through,
 * and anything else falls back to the caller's specific sentence.
 */
export function errorText(err: unknown, fallback: string): string {
  const apiErr = (err ?? {}) as Partial<ApiError>;
  const code = typeof apiErr.code === 'string' ? apiErr.code : '';
  if (code && ERROR_COPY[code]) return ERROR_COPY[code];
  const message = typeof apiErr.message === 'string' ? apiErr.message.trim() : '';
  if (message && isReadablePersian(message)) return message;
  return fallback;
}
