const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFa(value: number | string): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export function formatFaNumber(value: number): string {
  return toFa(value.toLocaleString('en-US'));
}

export function formatPercent(progress: number): string {
  return toFa(Math.round(Math.max(0, Math.min(1, progress)) * 100)) + '٪';
}

export function formatRelativeTime(unixSec: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return 'لحظاتی پیش';
  if (diff < 3600) return `${toFa(Math.floor(diff / 60))} دقیقه پیش`;
  if (diff < 86400) return `${toFa(Math.floor(diff / 3600))} ساعت پیش`;
  const days = Math.floor(diff / 86400);
  if (days < 30) return `${toFa(days)} روز پیش`;
  return `${toFa(Math.floor(days / 30))} ماه پیش`;
}

export function formatDeadline(unixSec: number | null | undefined): string {
  if (!unixSec) return '';
  const diff = unixSec - Math.floor(Date.now() / 1000);
  if (diff <= 0) return 'مهلت گذشته';
  if (diff < 3600) return `${toFa(Math.ceil(diff / 60))} دقیقه مانده`;
  if (diff < 86400) return `${toFa(Math.ceil(diff / 3600))} ساعت مانده`;
  return `${toFa(Math.ceil(diff / 86400))} روز مانده`;
}

export function activityLabel(kind: string, meta: Record<string, unknown> | null): string {
  const label = meta?.label ? String(meta.label) : '';
  const pledged = meta?.pledged ? formatFaNumber(Number(meta.pledged)) : '';
  const unit = meta?.unit ? String(meta.unit) : '';
  const done = meta?.done ? formatFaNumber(Number(meta.done)) : '';

  switch (kind) {
    case 'khatm_created':
      return 'ختم را ایجاد کرد';
    case 'claim_created':
      return label ? `${label} را برداشت` : `تعهد ${pledged} ${unit} ثبت کرد`;
    case 'claim_done':
      return label ? `${label} را تایید کرد` : `${done} عدد را تایید کرد`;
    case 'claim_released':
      return label ? `${label} را رها کرد` : 'سهم خود را رها کرد';
    case 'claim_reverted':
      return label ? `تکمیل ${label} را برگرداند` : 'انجام سهم را برگرداند';
    case 'chain_passed': {
      const nextName = meta?.next_name ? String(meta.next_name) : '';
      return nextName
        ? `${label ? `${label} را ` : 'باتون زنجیره را '}به ${nextName} پاس داد`
        : 'باتون زنجیره را پاس داد';
    }
    case 'khatm_completed':
      return 'ختم تکمیل شد';
    case 'khatm_closed':
      return 'ختم را بست';
    case 'khatm_updated':
      return 'اطلاعات ختم را ویرایش کرد';
    default:
      return 'فعالیت جدید';
  }
}
