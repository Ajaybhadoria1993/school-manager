/**
 * The days a page looks at (2026-12-12, owner: "aage piche aur current date rahe, phir week, month, year, aur custom par calendar khule"):
 * one day, a week (Monday to Sunday), a month, a school year (April to March) or any days picked on the calendar. The arrows move to the
 * same length before or after. Days are "2026-12-16". The website has the same rules (FrontEnd-React/src/utils/datePeriod.ts).
 */
import { addDays, shortDay, weekdayDay } from './dates';

export type PeriodKind = 'day' | 'week' | 'month' | 'year' | 'custom';

export interface Days {
  from: string;
  to: string;
}

export interface Period extends Days {
  kind: PeriodKind;
}

const DAY_MS = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const two = (n: number) => String(n).padStart(2, '0');

export const MONTH_NAMES =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

/** "2026-12" moved by so many months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export const monthEnd = (month: string) =>
  addDays(`${shiftMonth(month, 1)}-01`, -1);

/** Monday is 0, Sunday is 6. */
export const weekdayFromMonday = (day: string) =>
  (new Date(at(day)).getUTCDay() + 6) % 7;

export const daysIn = (d: Days) =>
  Math.round((at(d.to) - at(d.from)) / DAY_MS) + 1;

/** The period of this kind that `day` falls in. */
export function periodOf(
  kind: Exclude<PeriodKind, 'custom'>,
  day: string,
): Period {
  if (kind === 'day') {
    return { kind, from: day, to: day };
  }
  if (kind === 'week') {
    const from = addDays(day, -weekdayFromMonday(day));
    return { kind, from, to: addDays(from, 6) };
  }
  if (kind === 'month') {
    const month = day.slice(0, 7);
    return { kind, from: `${month}-01`, to: monthEnd(month) };
  }
  const [y, m] = day.split('-').map(Number);
  const first = m >= 4 ? y : y - 1;
  return { kind, from: `${first}-04-01`, to: `${first + 1}-03-31` };
}

/** The same length just before (-1) or just after (1); custom days move by as many days as there are. */
export function stepPeriod(p: Period, by: -1 | 1): Period {
  if (p.kind === 'custom') {
    const n = daysIn(p) * by;
    return { kind: 'custom', from: addDays(p.from, n), to: addDays(p.to, n) };
  }
  if (p.kind === 'month') {
    return periodOf('month', `${shiftMonth(p.from.slice(0, 7), by)}-01`);
  }
  if (p.kind === 'year') {
    return periodOf('year', `${Number(p.from.slice(0, 4)) + by}-04-01`);
  }
  return periodOf(p.kind, addDays(p.from, by * (p.kind === 'week' ? 7 : 1)));
}

/** Days picked on the calendar; a single day is the same as stepping to it. */
export const pickedPeriod = (d: Days): Period =>
  d.from === d.to
    ? periodOf('day', d.from)
    : { kind: 'custom', from: d.from, to: d.to };

/** Nothing after today is asked for when days to come have nothing to show. */
export const upTo = (d: Days, today: string): Days => ({
  from: d.from > today ? today : d.from,
  to: d.to > today ? today : d.to,
});

/** What a figure of these days is compared with, in the website's words ("vs yesterday"). */
export function versusWords(period: Period, today: string): string {
  const words: Record<PeriodKind, string> = {
    day: period.from === today ? 'yesterday' : 'day before',
    week: 'last week',
    month: 'last month',
    year: 'last year',
    custom: 'previous period',
  };
  return `vs ${words[period.kind]}`;
}

/** The tabs' own names while they are not the open one. */
export const PERIOD_TAB: Record<PeriodKind, string> = {
  day: 'Today',
  week: 'This Week',
  month: 'This Month',
  year: 'This Year',
  custom: 'Custom',
};

/** "14 – 20 Dec", "28 Dec – 3 Jan", "1 Apr 2025 – 31 Mar 2026". */
export function daysLabel(d: Days): string {
  if (d.from === d.to) {
    return shortDay(d.from);
  }
  if (d.from.slice(0, 7) === d.to.slice(0, 7)) {
    return `${Number(d.from.slice(8))} – ${shortDay(d.to)}`;
  }
  return d.from.slice(0, 4) === d.to.slice(0, 4)
    ? `${shortDay(d.from)} – ${shortDay(d.to)}`
    : `${shortDay(d.from)} ${d.from.slice(0, 4)} – ${shortDay(
        d.to,
      )} ${d.to.slice(0, 4)}`;
}

/** The school's working days of the days chosen: "21 working days", "1 working day", "No working days". */
export const workingDaysText = (n: number) =>
  n === 0 ? 'No working days' : `${n} working day${n === 1 ? '' : 's'}`;

/** The home's line: one day says "Working day" (no count), more days the count. */
export const workingDayTag = (n: number, oneDay: boolean) =>
  oneDay ? (n === 0 ? 'No working day' : 'Working day') : workingDaysText(n);

/** What the open tab says: "Today, 12 Dec", "Wed, 16 Dec", "14 – 20 Dec", "December 2026", "2026-27", "3 – 9 Dec". */
export function periodLabel(p: Period, today: string): string {
  if (p.kind === 'day') {
    const near: Record<string, string> = {
      [today]: 'Today',
      [addDays(today, -1)]: 'Yesterday',
      [addDays(today, 1)]: 'Tomorrow',
    };
    return near[p.from]
      ? `${near[p.from]}, ${shortDay(p.from)}`
      : weekdayDay(p.from);
  }
  if (p.kind === 'month') {
    return `${MONTH_NAMES[Number(p.from.slice(5, 7)) - 1]} ${p.from.slice(
      0,
      4,
    )}`;
  }
  if (p.kind === 'year') {
    return `${p.from.slice(0, 4)}-${p.to.slice(2, 4)}`;
  }
  return daysLabel(p);
}

/** The same days in words for the middle of a line: "on 16 Dec", "in December 2026", "from 3 – 9 Dec". */
export const inPeriod = (p: Period, today: string) =>
  p.kind === 'day'
    ? p.from === today
      ? 'today'
      : `on ${shortDay(p.from)}`
    : p.kind === 'custom' || p.kind === 'week'
    ? `in ${daysLabel(p)}`
    : `in ${periodLabel(p, today)}`;

/** The weeks of a month for the calendar, Monday first; null is a day of another month. */
export function monthCells(month: string): (string | null)[] {
  const lead = weekdayFromMonday(`${month}-01`);
  const last = Number(monthEnd(month).slice(8));
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= last; d += 1) {
    cells.push(`${month}-${two(d)}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

/** The ready-made days beside the calendar (the ones the tabs do not have). */
export function quickDays(today: string): { label: string; days: Days }[] {
  const week = periodOf('week', today);
  const month = periodOf('month', today);
  const year = periodOf('year', today);
  return [
    {
      label: 'Yesterday',
      days: { from: addDays(today, -1), to: addDays(today, -1) },
    },
    { label: 'Last 7 days', days: { from: addDays(today, -6), to: today } },
    { label: 'Last week', days: stepPeriod(week, -1) },
    { label: 'Last month', days: stepPeriod(month, -1) },
    {
      label: 'Last 3 months',
      days: { from: `${shiftMonth(today.slice(0, 7), -2)}-01`, to: today },
    },
    { label: 'Last year', days: stepPeriod(year, -1) },
  ];
}
