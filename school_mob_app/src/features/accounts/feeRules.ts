/**
 * The sums the fee windows show before anything is saved (the same as the website's utils/fees.ts, and as the server works them out): the days
 * and amounts of a way of paying, what a student's open instalments are, and what a discount takes off. All in paise, so never a paisa out.
 */
import { MONTH_NAMES, shiftMonth } from '@/core/utils/dateRange';

export type PlanType =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'once'
  | 'custom';

export const PLAN_TYPES: { id: PlanType; label: string }[] = [
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Every 3 months' },
  { id: 'half_yearly', label: 'Every 6 months' },
  { id: 'once', label: 'Once' },
  { id: 'custom', label: 'Custom' },
];

export interface YearDays {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status?: string;
}

export const paise = (rupee: number) => Math.round(rupee * 100);

/** Equal whole rupees, the last one taking what is left over. */
export function equalSplit(total: number, count: number): number[] {
  const all = paise(total);
  const step = all >= count * 100 ? 100 : 1;
  const each = Math.floor(all / count / step) * step;
  return Array.from(
    { length: count },
    (_, i) => (i < count - 1 ? each : all - each * (count - 1)) / 100,
  );
}

const MONTHS_BETWEEN: Record<Exclude<PlanType, 'custom'>, number> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  once: 12,
};

/** The 10th of the first month of each period, never outside the session. */
export function planDates(
  type: Exclude<PlanType, 'custom'>,
  startDate: string,
  endDate: string,
): string[] {
  const out: string[] = [];
  for (let after = 0; after < 12; after += MONTHS_BETWEEN[type]) {
    const tenth = `${shiftMonth(startDate.slice(0, 7), after)}-10`;
    const day = tenth < startDate ? startDate : tenth;
    if (day > endDate) {
      break;
    }
    out.push(day);
  }
  return out;
}

interface PlanLine {
  kind: string;
  name: string;
  dueDate: string;
  amount: number;
  paid: number;
  off: number;
}

/** How one student pays the yearly fee: instalments with money on them are kept, the rest is placed again. */
export function studentPlan<T extends PlanLine>(
  lines: readonly T[],
  year: { startDate: string; endDate: string },
  today: string,
) {
  const yearly = lines.filter(l => l.kind === 'yearly');
  const kept = yearly.filter(l => l.paid + l.off > 0);
  const open = yearly
    .filter(l => l.paid + l.off === 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const rest = open.reduce((sum, l) => sum + paise(l.amount), 0) / 100;
  const after = kept.reduce(
    (day, l) => (l.dueDate > day ? l.dueDate : day),
    '',
  );
  const datesOf = (type: Exclude<PlanType, 'custom'>) =>
    planDates(type, year.startDate, year.endDate).filter(d => d > after);
  const rowsOf = (type: Exclude<PlanType, 'custom'>) => {
    let dates = datesOf(type);
    if (dates.length === 0) {
      dates = [
        today < year.startDate
          ? year.startDate
          : today > year.endDate
          ? year.endDate
          : today,
      ];
    }
    const amounts = equalSplit(rest, dates.length);
    return dates.map((dueDate, i) => ({ dueDate, amount: amounts[i] }));
  };
  const rows = open.map(l => ({ dueDate: l.dueDate, amount: l.amount }));
  const same = (dates: string[]) =>
    dates.length === rows.length &&
    dates.every((d, i) => d === rows[i].dueDate);
  const type: PlanType =
    (['monthly', 'quarterly', 'half_yearly', 'once'] as const).find(way =>
      same(datesOf(way)),
    ) ?? 'custom';
  return { kept, rest, rows, type, rowsOf };
}

/** Every month of a session, "2026-04" to "2027-03". */
export function monthsOf(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  for (
    let month = startDate.slice(0, 7);
    month <= endDate.slice(0, 7) && out.length < 36;
    month = shiftMonth(month, 1)
  ) {
    out.push(month);
  }
  return out;
}

const monthLabel = (month: string) =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** The name of a month's bus fee, as the server writes it. */
export const busMonthName = (month: string) => `Bus fee: ${monthLabel(month)}`;
export const BUS_YEAR_NAME = 'Bus fee for the year';
export const shortMonth = (month: string) =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1].slice(0, 3)} ${month.slice(
    0,
    4,
  )}`;

/**
 * What a discount takes off: of the yearly fee (every fee when there is none), never of what is paid. A percent is of the whole yearly fee, or
 * of what is left of it. The server's `discountShares` rounds a percent to whole rupees the same way.
 */
export function discountSum(
  lines: readonly (PlanLine & { id: string })[],
  d: { mode: 'percent' | 'amount'; value: number; on: 'total' | 'left' },
) {
  const yearly = lines.filter(l => l.kind === 'yearly');
  const base = yearly.length > 0 ? yearly : lines;
  const whole = base.reduce((s, l) => s + paise(l.amount), 0);
  const left = base.reduce(
    (s, l) => s + Math.max(0, paise(l.amount) - paise(l.paid) - paise(l.off)),
    0,
  );
  const value = Number.isFinite(d.value) && d.value > 0 ? d.value : 0;
  const asked =
    d.mode === 'percent'
      ? Math.round((((d.on === 'left' ? left : whole) / 100) * value) / 100) *
        100
      : paise(value);
  const off = Math.min(asked, left);
  return {
    yearly: yearly.length > 0,
    whole: whole / 100,
    paid: (whole - left) / 100,
    left: left / 100,
    off: off / 100,
    after: (left - off) / 100,
    tooMuch: asked > left,
  };
}
