import {
  addDays,
  clock12,
  longDay,
  shortDay,
  todayInIndia,
} from '@/core/utils/dates';

/** "5 Dec" from a day or a full time. */
export const day = (iso: string) => shortDay(iso.slice(0, 10));

/** "5 Dec 2026" from a day or a full time. */
export const fullDay = (iso: string | null | undefined) =>
  iso ? longDay(iso.slice(0, 10)) : '';

/** An exam's day: "Today", "Tomorrow", else "5 Dec 2026". */
export function nearDay(iso: string, now = new Date()): string {
  const on = iso.slice(0, 10);
  const today = todayInIndia(now);
  return on === today
    ? 'Today'
    : on === addDays(today, 1)
    ? 'Tomorrow'
    : longDay(on);
}

/** ₹12,500 or ₹12,500.50 (Indian grouping; paise only when there are some, as the website writes it). */
export const rupees = (n: number | null | undefined) => {
  const paise = Math.round((n ?? 0) * 100);
  const amount = Math.abs(paise) / 100;
  const text = amount.toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${paise < 0 ? '-' : ''}₹${text}`;
};

/** "5 Dec" or "5 Dec – 8 Dec". */
export const dayRange = (from?: string | null, to?: string | null) =>
  !from ? '' : !to || to === from ? day(from) : `${day(from)} – ${day(to)}`;

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** [1,2,3,4,5,6] → "Mon – Sat". */
export function weekdays(days: number[] | undefined): string {
  const list = [...(days ?? [])].sort((a, b) => a - b);
  if (list.length === 0) {
    return '';
  }
  const run = list.every((d, i) => i === 0 || d === list[i - 1] + 1);
  return run && list.length > 2
    ? `${DAYS[list[0]]} – ${DAYS[list[list.length - 1]]}`
    : list.map(d => DAYS[d]).join(', ');
}

export const timeRange = (start?: string | null, end?: string | null) =>
  start && end ? `${clock12(start)} – ${clock12(end)}` : '';

/** Joins the words that exist: "Teacher · 98…". */
export const dot = (...parts: (string | number | null | undefined | false)[]) =>
  parts
    .filter(p => p !== null && p !== undefined && p !== false && p !== '')
    .join(' · ');

export const plural = (
  n: number,
  one: string,
  // "class" → "classes", "box" → "boxes", "day" → "days".
  many = /(s|x|ch|sh)$/.test(one) ? `${one}es` : `${one}s`,
) => `${n} ${n === 1 ? one : many}`;

/** "half_yearly" → "Half yearly". */
export const sentence = (key: string | null | undefined) =>
  key === 'upi' || key === 'dd'
    ? key.toUpperCase()
    : key
    ? key.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
    : '';
