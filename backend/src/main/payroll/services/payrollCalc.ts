/**
 * The sums of a salary slip (no database), so every rule can be tested alone. Money is in rupees with at most 2 decimals; each figure is
 * rounded to the paisa as it is made, so what the slip shows adds up exactly.
 */
export interface Earning {
  name: string;
  amount: number;
}
/** A deduction written as a fixed amount, or as a percentage of the basic pay (Provident fund 12%). */
export interface DeductionRule {
  name: string;
  kind: "amount" | "percent";
  value: number;
}
export interface Adjustment {
  name: string;
  /** Plus adds to the pay (a bonus), minus takes off (an advance recovered). */
  amount: number;
}

export interface SlipInput {
  basic: number;
  allowances: Earning[];
  deductions: DeductionRule[];
  daysInMonth: number;
  /** Days of the month before the person joined (or after they left): not paid. */
  notEmployedDays: number;
  absentDays: number;
  leaveDays: number;
  paidLeaves: number;
  /** Half days that no paid leave covered, and what each costs in pay as a share of a day (the school's half day rule, 2026-12-23); none without a rule. */
  halfDaysUncovered?: number;
  halfDayCut?: number;
  /** The accountant's own number of unpaid days, when she does not agree with the attendance. */
  unpaidDaysOverride: number | null;
  adjustments: Adjustment[];
}

export interface SlipFigures {
  gross: number;
  perDay: number;
  /** The days that are not paid: absent, leave beyond the paid ones, and days outside the person's time here (or the override). */
  unpaidDays: number;
  lossOfPay: number;
  deductions: { name: string; amount: number }[];
  deducted: number;
  adjusted: number;
  net: number;
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paise: number) => paise / 100;

export function slipFigures(i: SlipInput): SlipFigures {
  const grossPaise = toPaise(i.basic) + i.allowances.reduce((s, a) => s + toPaise(a.amount), 0);
  const leaveUnpaid = Math.max(0, i.leaveDays - i.paidLeaves);
  const halfDayCost = (i.halfDaysUncovered ?? 0) * (i.halfDayCut ?? 0);
  const counted = i.notEmployedDays + i.absentDays + leaveUnpaid + halfDayCost;
  const unpaidDays = Math.min(i.daysInMonth, i.unpaidDaysOverride ?? counted);
  const lossPaise = Math.min(grossPaise, Math.round((grossPaise * unpaidDays) / i.daysInMonth));
  const deductions = i.deductions.map((d) => ({ name: d.name, paise: d.kind === "percent" ? Math.round((toPaise(i.basic) * d.value) / 100) : toPaise(d.value) }));
  const deductedPaise = deductions.reduce((s, d) => s + d.paise, 0);
  const adjustedPaise = i.adjustments.reduce((s, a) => s + toPaise(a.amount), 0);
  const netPaise = Math.max(0, grossPaise - lossPaise - deductedPaise + adjustedPaise);
  return {
    gross: toRupees(grossPaise),
    perDay: toRupees(Math.round(grossPaise / i.daysInMonth)),
    unpaidDays,
    lossOfPay: toRupees(lossPaise),
    deductions: deductions.map((d) => ({ name: d.name, amount: toRupees(d.paise) })),
    deducted: toRupees(deductedPaise),
    adjusted: toRupees(adjustedPaise),
    net: toRupees(netPaise),
  };
}

/** What a person's days of a month come to, from the school's own day statuses (attendance/services/teacher.service.ts `dayStatus`): only present, late, absent and leave count; a holiday, a day off, a day before they were added, a day of a person with no login and days not come yet do not. */
export function tallyMonth(statuses: string[]) {
  const count = (...of: string[]) => statuses.filter((s) => of.includes(s)).length;
  // A half day is a day they came: nothing is taken from the pay for it.
  return { present: count("present", "late", "half_day"), absent: count("absent"), leave: count("leave") };
}

/** Days of the month "YYYY-MM" before `joined` and after `left` (the person was not here): counted as not paid. */
export function daysNotEmployed(month: string, daysInMonth: number, joined: string | null, left: string | null): number {
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const dayNo = (d: string) => Number(d.slice(8, 10));
  let out = 0;
  if (joined && joined > first) out += joined > last ? daysInMonth : dayNo(joined) - 1;
  if (left && left < last && !(joined && joined > last)) out += left < first ? daysInMonth - out : daysInMonth - dayNo(left);
  return Math.min(daysInMonth, out);
}

export const daysIn = (month: string): number => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
