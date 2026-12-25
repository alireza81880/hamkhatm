/**
 * Shared calendar helpers for HamKhatm (client + Cloudflare Worker).
 * Pure math, zero dependencies: Jalali (Solar Hijri), Hijri (Qamari) and occasion lookup.
 */

export const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
];

export const HIJRI_MONTHS = [
  'محرم', 'صفر', 'ربیع‌الاول', 'ربیع‌الثانی', 'جمادی‌الاول', 'جمادی‌الثانی',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذی‌القعده', 'ذی‌الحجه'
];

const div = (a: number, b: number) => Math.trunc(a / b);
const mod = (a: number, b: number) => a - Math.trunc(a / b) * b;

const JALALI_BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jm = jp;
  let jump = 0;
  let leap = 0;
  for (let i = 1; i < bl; i += 1) {
    jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

export function gregorianToJdn(gy: number, gm: number, gd: number): number {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

export function jdnToGregorian(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

export function gregorianToJalali(gy: number, gm: number, gd: number): { jy: number; jm: number; jd: number } {
  const jdn = gregorianToJdn(gy, gm, gd);
  const g = jdnToGregorian(jdn);
  let jy = g.gy - 621;
  const r = jalCal(jy);
  const jdn1f = gregorianToJdn(r.gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): { gy: number; gm: number; gd: number } {
  const r = jalCal(jy);
  const jdn = gregorianToJdn(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  return jdnToGregorian(jdn);
}

/** Tabular (Kuwaiti) Hijri conversion. Accurate within ±1 day of local moon sighting. */
export function jdnToHijri(jdn: number): { hy: number; hm: number; hd: number } {
  let l = jdn - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  l = l - 10631 * n + 354;
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29;
  const hm = Math.floor((24 * l) / 709);
  const hd = l - Math.floor((709 * hm) / 24);
  const hy = 30 * n + j - 30;
  return { hy, hm, hd };
}

export function hijriToJdn(hy: number, hm: number, hd: number): number {
  return (
    Math.floor((11 * hy + 3) / 30) +
    354 * hy +
    30 * hm -
    Math.floor((hm - 1) / 2) +
    hd +
    1948440 -
    385
  );
}

export function gregorianToHijri(gy: number, gm: number, gd: number): { hy: number; hm: number; hd: number } {
  return jdnToHijri(gregorianToJdn(gy, gm, gd));
}

export function hijriToGregorian(hy: number, hm: number, hd: number): { gy: number; gm: number; gd: number } {
  return jdnToGregorian(hijriToJdn(hy, hm, hd));
}

export function formatJalali(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return `${toFaDigits(j.jd)} ${JALALI_MONTHS[j.jm - 1]} ${toFaDigits(j.jy)}`;
}

export function formatJalaliWithTime(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${formatJalali(unixSec)} • ${toFaDigits(`${hh}:${mm}`)}`;
}

const TEHRAN_OFFSET_SEC = 3.5 * 3600;

/** Gregorian Y/M/D of the given instant in Iran Standard Time (UTC+03:30). */
export function tehranDateParts(unixSec: number): { gy: number; gm: number; gd: number } {
  const d = new Date((unixSec + TEHRAN_OFFSET_SEC) * 1000);
  return { gy: d.getUTCFullYear(), gm: d.getUTCMonth() + 1, gd: d.getUTCDate() };
}

export function tehranJalaliParts(unixSec: number): { jy: number; jm: number; jd: number } {
  const g = tehranDateParts(unixSec);
  return gregorianToJalali(g.gy, g.gm, g.gd);
}

/** Unix time of 20:00 Iran time for a given Jalali date. */
export function jalaliToTehranUnix(jy: number, jm: number, jd: number, hour = 20): number {
  const g = jalaliToGregorian(jy, jm, jd);
  return Math.floor(Date.UTC(g.gy, g.gm - 1, g.gd, hour, 0, 0) / 1000) - TEHRAN_OFFSET_SEC;
}

/** Next yearly anniversary of a Jalali month/day (local device time). */
export function nextAnniversary(jm: number, jd: number, fromSec: number = Math.floor(Date.now() / 1000)): number {
  const d = new Date(fromSec * 1000);
  const jy = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate()).jy;
  for (let y = jy; y <= jy + 1; y += 1) {
    const g = jalaliToGregorian(y, jm, jd);
    const ts = Math.floor(new Date(g.gy, g.gm - 1, g.gd, 20, 0, 0, 0).getTime() / 1000);
    if (ts > fromSec) return ts;
  }
  return fromSec + 365 * 86400;
}

/** Next yearly anniversary in Iran time (Worker/cron friendly). */
export function nextAnniversaryTehran(jm: number, jd: number, fromSec: number): number {
  const jy = tehranJalaliParts(fromSec).jy;
  for (let y = jy; y <= jy + 1; y += 1) {
    const ts = jalaliToTehranUnix(y, jm, jd);
    if (ts > fromSec) return ts;
  }
  return fromSec + 365 * 86400;
}

/** Parses an `<input type="date">` value (YYYY-MM-DD) into unix seconds at local noon. */
export function dateInputToUnix(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor(d.getTime() / 1000);
}

export function unixToDateInput(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function localDayStart(unixSec: number): number {
  const d = new Date(unixSec * 1000);
  d.setHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

export function localAt(unixSec: number, hour: number, minute = 0): number {
  const d = new Date(unixSec * 1000);
  d.setHours(hour, minute, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/** Thursday evening (شب جمعه) after Maghrib, strictly after `fromSec`. */
export function nextFridayEvening(fromSec: number): number {
  const d = new Date(fromSec * 1000);
  const day = d.getDay(); // 0=Sun ... 4=Thu, 5=Fri, 6=Sat
  let delta = (4 - day + 7) % 7;
  let candidate = localDayStart(fromSec) + delta * 86400;
  candidate = localAt(candidate, 20, 0);
  if (candidate <= fromSec) candidate += 7 * 86400;
  return candidate;
}

/** Next first-of-month (Jalali) at 20:00 local. */
export function nextJalaliMonthStart(fromSec: number): number {
  const d = new Date(fromSec * 1000);
  const j = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  let jy = j.jy;
  let jm = j.jm + 1;
  if (jm > 12) {
    jm = 1;
    jy += 1;
  }
  const g = jalaliToGregorian(jy, jm, 1);
  const base = Math.floor(new Date(g.gy, g.gm - 1, g.gd, 20, 0, 0, 0).getTime() / 1000);
  return base > fromSec ? base : base + 30 * 86400;
}

export type RecurrenceFrequency = 'weekly_friday' | 'daily' | 'monthly';

export const RECURRENCE_LABELS: Record<RecurrenceFrequency, string> = {
  weekly_friday: 'هر شب جمعه',
  daily: 'هر روز',
  monthly: 'هر ماه'
};

export function nextRecurringRun(frequency: RecurrenceFrequency, fromSec: number): number {
  if (frequency === 'weekly_friday') return nextFridayEvening(fromSec);
  if (frequency === 'monthly') return nextJalaliMonthStart(fromSec);
  const today = localAt(fromSec, 20, 0);
  return today > fromSec ? today : today + 86400;
}

export type OccasionKey =
  | 'friday'
  | 'muharram'
  | 'ashura'
  | 'arbaeen'
  | 'fatimiyeh'
  | 'nimeh_shaban'
  | 'ramadan'
  | 'qadr'
  | 'fitr'
  | 'ghadir';

export interface Occasion {
  key: OccasionKey;
  title: string;
  subtitle: string;
  template_id: string;
  suggested_title: string;
  suggested_niyat: string;
  next_at: number;
  icon: string;
  weekly?: boolean;
}

interface HijriEventDef {
  key: OccasionKey;
  hm: number;
  hd: number;
  title: string;
  subtitle: string;
  template_id: string;
  suggested_title: string;
  suggested_niyat: string;
  icon: string;
}

const HIJRI_EVENTS: HijriEventDef[] = [
  {
    key: 'muharram',
    hm: 1,
    hd: 1,
    title: 'ماه محرم',
    subtitle: 'آغاز ماه محرم و عزاداری سیدالشهدا (ع)',
    template_id: 'tpl_ziyarat',
    suggested_title: 'ختم زیارت عاشورا محرم',
    suggested_niyat: 'توسل به سیدالشهدا (ع)',
    icon: 'moon'
  },
  {
    key: 'ashura',
    hm: 1,
    hd: 10,
    title: 'عاشورا',
    subtitle: 'دههٔ عاشورا و شهادت امام حسین (ع)',
    template_id: 'tpl_ziyarat',
    suggested_title: 'ختم زیارت عاشورا',
    suggested_niyat: 'شادی روح شهدای کربلا',
    icon: 'candle'
  },
  {
    key: 'arbaeen',
    hm: 2,
    hd: 20,
    title: 'اربعین حسینی',
    subtitle: 'چهلم شهادت سیدالشهدا (ع)',
    template_id: 'tpl_ziyarat',
    suggested_title: 'ختم صلوات اربعین',
    suggested_niyat: 'زيارت کربلا و شفای قلوب',
    icon: 'sparkles'
  },
  {
    key: 'fatimiyeh',
    hm: 6,
    hd: 3,
    title: 'فاطمیه',
    subtitle: 'شهادت حضرت فاطمه زهرا (س)',
    template_id: 'tpl_quran30',
    suggested_title: 'ختم قرآن فاطمیه',
    suggested_niyat: 'شادی روح حضرت فاطمه زهرا (س)',
    icon: 'flower'
  },
  {
    key: 'nimeh_shaban',
    hm: 8,
    hd: 15,
    title: 'نیمه شعبان',
    subtitle: 'زادروز حضرت صاحب‌الزمان (عج)',
    template_id: 'tpl_salawat',
    suggested_title: 'ختم صلوات نیمه شعبان',
    suggested_niyat: 'تعجیل در فرج امام زمان (عج)',
    icon: 'star'
  },
  {
    key: 'ramadan',
    hm: 9,
    hd: 1,
    title: 'ماه رمضان',
    subtitle: 'بهار قرآن — ماه بندگی و روزه',
    template_id: 'tpl_quran30',
    suggested_title: 'ختم قرآن ماه رمضان',
    suggested_niyat: 'توفیق در ماه رمضان',
    icon: 'moon'
  },
  {
    key: 'qadr',
    hm: 9,
    hd: 21,
    title: 'شب‌های قدر',
    subtitle: 'شب قدر، شب تقدیر و دعا',
    template_id: 'tpl_quran30',
    suggested_title: 'ختم قرآن شب قدر',
    suggested_niyat: 'درک شب‌های قدر',
    icon: 'sparkles'
  },
  {
    key: 'fitr',
    hm: 10,
    hd: 1,
    title: 'عید فطر',
    subtitle: 'عید بندگی و پایان ماه رمضان',
    template_id: 'tpl_salawat',
    suggested_title: 'ختم صلوات عید فطر',
    suggested_niyat: 'قبول طاعات',
    icon: 'star'
  },
  {
    key: 'ghadir',
    hm: 12,
    hd: 18,
    title: 'عید غدیر',
    subtitle: 'عید ولایت و امامت',
    template_id: 'tpl_salawat',
    suggested_title: 'ختم صلوات عید غدیر',
    suggested_niyat: 'توسل به امیرالمؤمنین (ع)',
    icon: 'star'
  }
];

function nextHijriOccurrence(hm: number, hd: number, nowSec: number): number {
  const now = new Date(nowSec * 1000);
  const today = gregorianToHijri(now.getFullYear(), now.getMonth() + 1, now.getDate());
  for (let offset = 0; offset <= 2; offset += 1) {
    const g = hijriToGregorian(today.hy + offset, hm, hd);
    const ts = Math.floor(new Date(g.gy, g.gm - 1, g.gd, 20, 0, 0, 0).getTime() / 1000);
    if (ts > nowSec) return ts;
  }
  return nowSec + 86400;
}

/** Upcoming occasions sorted by time (default horizon: 120 days). */
export function getUpcomingOccasions(nowSec: number = Math.floor(Date.now() / 1000), horizonDays = 120): Occasion[] {
  const horizon = nowSec + horizonDays * 86400;
  const list: Occasion[] = [];

  const fridayAt = nextFridayEvening(nowSec);
  if (fridayAt > nowSec && fridayAt <= horizon) {
    list.push({
      key: 'friday',
      title: 'شب جمعه',
      subtitle: 'ختم صلوات و توسل شب جمعه',
      template_id: 'tpl_salawat',
      suggested_title: 'ختم صلوات شب جمعه',
      suggested_niyat: 'توسل به حضرت صاحب‌الزمان (عج)',
      next_at: fridayAt,
      icon: 'calendar',
      weekly: true
    });
  }

  for (const ev of HIJRI_EVENTS) {
    const ts = nextHijriOccurrence(ev.hm, ev.hd, nowSec);
    if (ts <= horizon) {
      list.push({
        key: ev.key,
        title: ev.title,
        subtitle: ev.subtitle,
        template_id: ev.template_id,
        suggested_title: ev.suggested_title,
        suggested_niyat: ev.suggested_niyat,
        next_at: ts,
        icon: ev.icon
      });
    }
  }

  return list.sort((a, b) => a.next_at - b.next_at);
}

export function countdownLabel(targetSec: number, nowSec: number = Math.floor(Date.now() / 1000)): string {
  const diff = targetSec - nowSec;
  if (diff <= 0) return 'همین حالا';
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${toFaDigits(days)} روز و ${toFaDigits(hours)} ساعت دیگر`;
  if (hours > 0) return `${toFaDigits(hours)} ساعت و ${toFaDigits(mins)} دقیقه دیگر`;
  return `${toFaDigits(mins)} دقیقه دیگر`;
}
