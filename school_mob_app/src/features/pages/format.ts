import { clock12, longDay, shortDay } from '@/core/utils/dates';

/** "5 Dec" from a day or a full time. */
export const day = (iso: string) => shortDay(iso.slice(0, 10));

/** "5 Dec 2026" from a day or a full time. */
export const fullDay = (iso: string | null | undefined) =>
  iso ? longDay(iso.slice(0, 10)) : '';

/** ₹12,500 (Indian grouping). */
export const rupees = (n: number | null | undefined) => {
  const whole = Math.round(n ?? 0);
  return `${whole < 0 ? '-' : ''}₹${Math.abs(whole).toLocaleString('en-IN')}`;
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

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** "half_yearly" → "Half yearly". */
export const sentence = (key: string | null | undefined) =>
  key ? key.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '';
