/**
 * The sums of the Collect fee screen on the phone, the same as the website's (2026-12-22/23, owner): an optional late fee on one fee that is
 * late on the day paid (the school's own rule gives the amount for a day, the cashier may write her own), where the money goes (the "After this
 * payment" list) and whether the payment leaves the year's last fee short. Money is worked in paise so a sum is never a paisa out.
 */
import { addDays } from '@/core/utils/dates';
import { fullDay, rupees } from '@/features/pages/format';
import type { FeeAccount, FeeLine } from './model';

const p = (n: number) => Math.round(n * 100);

/** The id the late fee has in the list before it is saved. */
export const LATE_FEE_ID = 'late-fee';
export const lateFineName = (fee: string) => `Late fine: ${fee}`;

/** The days a fee is late on the day it is paid: from its due date, never below 0. */
export function daysLate(dueDate: string, day: string): number {
  if (!dueDate || !day) {
    return 0;
  }
  const days = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) /
      86_400_000,
  );
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/** The late fee the days make at an amount for each day; 0 when no amount for a day is typed. */
export function lateFeeFor(days: number, perDay: number): number {
  if (!(days > 0) || !(perDay > 0)) {
    return 0;
  }
  return Math.round(days * Math.round(perDay * 100)) / 100;
}

/** The school's late-fine rule as an amount for each day (a month is 30 days, a year 365); '' when there is no rule. */
export function perDayRate(account: Pick<FeeAccount, 'lateFine'>): string {
  const rule = account.lateFine;
  if (!rule || !(rule.amount > 0)) {
    return '';
  }
  const each =
    rule.per === 'day'
      ? rule.amount
      : rule.per === 'month'
      ? rule.amount / 30
      : rule.amount / 365;
  return String(Math.round(each * 100) / 100);
}

/** The fees a late fee may be put on: still owed, gone by on the day paid, not let go, no late fine on them yet. */
export function lateChoices(account: FeeAccount, day: string): FeeLine[] {
  const fined = new Set(
    account.lines.filter(l => l.kind === 'fine').map(l => l.name),
  );
  const letGo = new Set((account.waivedFines ?? []).map(w => w.lineId));
  return account.lines.filter(
    l =>
      l.kind !== 'fine' &&
      l.due > 0 &&
      l.dueDate < day &&
      !letGo.has(l.id) &&
      !fined.has(lateFineName(l.name)),
  );
}

/** The late fee for a fee on a day at an amount for each day, after the school's days of grace; '' when nothing comes of it. */
export function lateFeeText(
  account: FeeAccount,
  line: FeeLine | undefined,
  day: string,
  each: string,
): string {
  if (!line || !(Number(each) > 0)) {
    return '';
  }
  const grace = account.lateFine?.graceDays ?? 0;
  const fee = lateFeeFor(
    Math.max(0, daysLate(line.dueDate, day) - grace),
    Number(each),
  );
  return fee > 0 ? String(fee) : '';
}

/** The fees with the late fee written in right after its fee, as the server will have them once it is saved. */
export function withLateFee(
  lines: readonly FeeLine[],
  on: FeeLine | undefined,
  fee: number,
): FeeLine[] {
  const at = on && fee > 0 ? lines.findIndex(l => l.id === on.id) : -1;
  if (at < 0 || !on) {
    return [...lines];
  }
  const fine: FeeLine = {
    id: LATE_FEE_ID,
    kind: 'fine',
    name: lateFineName(on.name),
    dueDate: on.dueDate,
    amount: fee,
    off: 0,
    net: fee,
    paid: 0,
    due: fee,
    status: 'late',
    addedBy: null,
  };
  return [...lines.slice(0, at + 1), fine, ...lines.slice(at + 1)];
}

/** Where an amount goes: the oldest fee first, what each owed, gets and still owes after. */
export function whereMoneyGoes(
  lines: readonly FeeLine[],
  amount: number,
): { id: string; name: string; before: number; amount: number; after: number }[] {
  let left = Number.isFinite(amount) ? p(amount) : 0;
  const out: {
    id: string;
    name: string;
    before: number;
    amount: number;
    after: number;
  }[] = [];
  for (const line of lines) {
    if (left <= 0) {
      break;
    }
    const owed = p(line.due);
    const part = Math.min(left, owed);
    if (part <= 0) {
      continue;
    }
    out.push({
      id: line.id,
      name: line.name,
      before: owed / 100,
      amount: part / 100,
      after: (owed - part) / 100,
    });
    left -= part;
  }
  return out;
}

/**
 * What the last fee of the year still owes after this payment, when it is a fee whose day has come and the payment pays part of it (the rest goes to
 * next year as the earlier year's fee). A last fee still to come that is paid in part is just a part payment: 0 then.
 */
export function shortLast(
  lines: readonly FeeLine[],
  paying: number,
  over: number,
): number {
  const owing = lines.filter(l => l.due > 0 && l.id !== LATE_FEE_ID);
  const last = owing[owing.length - 1];
  if (!last || last.status === 'upcoming' || over > 0) {
    return 0;
  }
  const closing = whereMoneyGoes(lines, paying).find(g => g.id === last.id);
  return closing && closing.after > 0 ? closing.after : 0;
}

/**
 * More than is owed is kept as advance (2026-12-27, owner): never refused, said first. Fees added in this session are paid from it first; what
 * is left goes into the next session's fees when it starts.
 */
export const advanceWords = (tooMuch: string, over: number, year: { name: string; endDate?: string }) =>
  `${tooMuch}. ${rupees(over)} stays with the school as advance. ${year.endDate ? `Till ${fullDay(year.endDate)}, any` : 'Any'} fee added in ${year.name}, such as an activity fee, is paid from it first. ${year.endDate ? `From ${fullDay(addDays(year.endDate, 1))}, when` : 'When'} the new session starts, what is left goes into next year's fees.`;

export const shortWords = (left: number) =>
  `${rupees(left)} of the last fee will stay unpaid. It goes to next year as this year's fee still to pay.`;
