import { equalSplit, type FeeGroup } from "../constants";

/**
 * The sums of a student's fee account (docs/fees.md), without a database. Days are written "2026-04-10" (they compare as text); money is
 * rupees, worked out in paise so nothing is lost.
 */

/** What a fee on an account is: from a group of the class's fees, or one the school wrote for this student ("own"). */
export type LineKind = FeeGroup | "own";
/** One fee a student owes: an instalment of the yearly fee, a separate or admission fee, or one of the student's own. */
export interface Line {
  id: string;
  kind: LineKind;
  /** The class's fee it came from (not for an instalment, or a student's own fee). */
  itemId: string | null;
  name: string;
  dueDate: string;
  amount: number;
  /** A separate fee only some students take, chosen for this one. */
  optional: boolean;
  /** The day this fee came into force for the student. */
  since: string;
}
/** What receipts have put on each fee: money paid, and the discount given for paying at once. */
export type Money = Map<string, { paid: number; off: number }>;
export interface StructureCalc {
  /** `amount` is what a new student pays, `oldAmount` what an old one pays. */
  items: { id: string; name: string; group: FeeGroup; amount: number; oldAmount: number; dueDate: string | null; optional: boolean }[];
  plan: { instalments: { dueDate: string; amount: number }[] } | null;
}
export interface Joining {
  type: "new" | "old";
  startDate: string;
  endDate: string;
  admissionDate: string;
}
export type Wanted = Omit<Line, "id" | "since">;
export interface Discount {
  mode: "percent" | "amount";
  value: number;
}
export type LineStatus = "paid" | "upcoming" | "due" | "late";
export interface LineView extends Line {
  discount: number;
  off: number;
  net: number;
  paid: number;
  due: number;
  status: LineStatus;
}
export interface Allocation {
  lineId: string;
  name: string;
  amount: number;
  off: number;
}
/** The discount a family gets by paying the whole yearly fee at once. */
export interface Offer {
  percent: number;
  lastDay: string;
  yearly: number;
  off: number;
  pay: number;
}

export const BALANCE_NAME = "Balance of yearly fee";
export const SETTLEMENT_NAME = "Final settlement";
const toP = (rupees: number) => Math.round(rupees * 100);
const toR = (paise: number) => paise / 100;
const sumP = (rows: { amount: number }[]) => rows.reduce((total, r) => total + toP(r.amount), 0);
export const sumOf = (rows: { amount: number }[]) => toR(sumP(rows));
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const nameKeyOf = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();
const clamp = (day: string, startDate: string, endDate: string) => (day < startDate ? startDate : day > endDate ? endDate : day);

const KIND_ORDER: Record<LineKind, number> = { admission: 0, yearly: 1, separate: 2, own: 3 };
/** In the order they fall due; on one day, admission, the yearly fee, then the rest. */
export const sortLines = <T extends { dueDate: string; kind: LineKind; name: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name, undefined, { numeric: true }));

/** An amount split by weights, in whole rupees where they fit, the last taking what is left over. */
export function splitBy(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const all = toP(total);
  const sum = weights.reduce((s, w) => s + toP(w), 0);
  if (sum === 0) return equalSplit(total, weights.length);
  if (all === sum) return [...weights];
  const step = all >= weights.length * 100 ? 100 : 1;
  let given = 0;
  return weights.map((weight, i) => {
    if (i === weights.length - 1) return toR(all - given);
    const part = Math.floor((all * toP(weight)) / sum / step) * step;
    given += part;
    return toR(part);
  });
}

/** The 10th of the month the session starts in, never before its first day: when a fee with no date of its own is due. */
export const firstDue = (startDate: string) => {
  const tenth = `${startDate.slice(0, 7)}-10`;
  return tenth < startDate ? startDate : tenth;
};

/** What a fee asks of a new student, or of an old one. */
export const amountFor = (item: { amount: number; oldAmount: number }, type: Joining["type"]) => (type === "old" ? item.oldAmount : item.amount);

/** What the amounts the school writes on the instalments add up to: the new students' yearly fee, or the old ones' where new students pay none. */
export const planBase = (newYearly: number, oldYearly: number) => newYearly || oldYearly;

/**
 * The instalment amounts of a yearly fee of `total`, from the ones the school wrote (they add up to `base`): those, when they are that fee's.
 * For the other kind of student, amounts the school wrote itself keep their shares; equal ones, and ones that no longer add up to the yearly
 * fee (the class page says so), are split equally.
 */
export function sharedAmounts(planned: number[], total: number, base: number): number[] {
  const sum = toR(planned.reduce((all, a) => all + toP(a), 0));
  if (toP(sum) === toP(total)) return planned;
  const equal = equalSplit(sum, planned.length).every((a, i) => a === planned[i]);
  return !equal && toP(sum) === toP(base) ? splitBy(total, planned) : equalSplit(total, planned.length);
}

/** What the class's fees ask of one student, fee by fee. */
export function wantedLines(structure: StructureCalc, who: Joining, chosen: { itemId: string | null; name: string }[]): Wanted[] {
  const out: Wanted[] = [];
  const yearly = structure.items.filter((i) => i.group === "yearly");
  const yearlyFor = (type: Joining["type"]) => sumOf(yearly.map((i) => ({ amount: amountFor(i, type) })));
  const total = yearlyFor(who.type);
  if (total > 0) {
    let rows = structure.plan?.instalments ?? [];
    if (rows.length === 0) rows = [{ dueDate: firstDue(who.startDate), amount: total }];
    else {
      const amounts = sharedAmounts(rows.map((r) => r.amount), total, planBase(yearlyFor("new"), yearlyFor("old")));
      rows = rows.map((r, i) => ({ dueDate: r.dueDate, amount: amounts[i] }));
    }
    rows.forEach((r, i) =>
      out.push({ kind: "yearly", itemId: null, name: rows.length === 1 ? "Yearly fee" : `Instalment ${i + 1} of ${rows.length}`, dueDate: r.dueDate, amount: r.amount, optional: false })
    );
  }
  for (const item of structure.items) {
    const amount = amountFor(item, who.type);
    if (item.group === "separate") {
      const taken = !item.optional || chosen.some((c) => c.itemId === item.id || nameKeyOf(c.name) === nameKeyOf(item.name));
      if (taken) out.push({ kind: "separate", itemId: item.id, name: item.name, dueDate: item.dueDate ?? who.startDate, amount, optional: item.optional });
    } else if (item.group === "admission") {
      out.push({ kind: "admission", itemId: item.id, name: item.name, dueDate: clamp(who.admissionDate, who.startDate, who.endDate), amount, optional: false });
    }
  }
  return out.filter((w) => w.amount > 0);
}

const moneyOn = (money: Money, id: string) => money.get(id) ?? { paid: 0, off: 0 };
const hasMoney = (money: Money, id: string) => toP(moneyOn(money, id).paid) + toP(moneyOn(money, id).off) > 0;

/**
 * A fee that a change of the class's fees may no longer touch: money is on it, or it was already in force on its date and the date has passed.
 * (One written after its own date, fees set up in the middle of the year, can still be corrected until money is on it.)
 */
export const isLocked = (line: Line, money: Money, today: string) => hasMoney(money, line.id) || (line.since <= line.dueDate && line.dueDate < today);

/**
 * A student's fees after a change of what the class asks. Locked fees stay as they are. The yearly fee never asks the same money twice: what
 * is locked counts towards the class's yearly fee, and the rest is spread over the dates after the last locked one (or is one balance when no
 * date is left). Other fees are the same fee when they came from the same class fee, or have the same name. `correcting`: the student was
 * marked the wrong kind (new or old), so a fee whose date has passed is put right too; only money keeps one as it is.
 */
export function mergeLines(existing: Line[], wanted: Wanted[], ctx: { money: Money; today: string; since: string; newId: () => string; correcting?: boolean }): Line[] {
  const locked = (line: Line) => (ctx.correcting ? hasMoney(ctx.money, line.id) : isLocked(line, ctx.money, ctx.today));
  const make = (w: Wanted): Line => ({ ...w, id: ctx.newId(), since: ctx.since });
  const result: Line[] = [];

  const yearly = existing.filter((l) => l.kind === "yearly");
  let asks = wanted.filter((w) => w.kind === "yearly");
  const kept = yearly.filter(locked);
  if (kept.length > 0) {
    const rest = toR(Math.max(0, sumP(asks) - sumP(kept)));
    const last = kept.reduce((day, l) => (l.dueDate > day ? l.dueDate : day), "");
    const ahead = asks.filter((w) => w.dueDate > last);
    if (rest <= 0) asks = [];
    else if (ahead.length > 0) {
      const parts = splitBy(rest, ahead.map((w) => w.amount));
      asks = ahead.map((w, i) => ({ ...w, amount: parts[i] }));
    } else asks = [{ kind: "yearly", itemId: null, name: BALANCE_NAME, dueDate: ctx.today > last ? ctx.today : last, amount: rest, optional: false }];
    result.push(...kept);
  }
  const open = yearly.filter((l) => !locked(l));
  for (const ask of asks) {
    if (ask.amount <= 0) continue;
    const at = open.findIndex((l) => l.dueDate === ask.dueDate);
    if (at >= 0) {
      const [old] = open.splice(at, 1);
      result.push({ ...old, name: ask.name, amount: ask.amount });
    } else result.push(make(ask));
  }

  const left = existing.filter((l) => l.kind !== "yearly");
  const take = (match: (l: Line) => boolean) => {
    const at = left.findIndex(match);
    return at >= 0 ? left.splice(at, 1)[0] : null;
  };
  // Matched by the class's own fee first, then by name (another class's copy of the same fee has another id).
  const pairs = wanted.filter((w) => w.kind !== "yearly").map((w) => ({ w, old: take((l) => l.kind === w.kind && l.itemId !== null && l.itemId === w.itemId) }));
  for (const pair of pairs) pair.old ??= take((l) => l.kind === pair.w.kind && nameKeyOf(l.name) === nameKeyOf(pair.w.name));
  for (const { w, old } of pairs) {
    if (!old) result.push(make(w));
    else result.push(locked(old) ? old : { ...old, ...w });
  }
  // A fee written for one student (money given back, asked again) is not the class's to take away.
  result.push(...left.filter((l) => locked(l) || l.kind === "own"));
  return sortLines(result);
}

/** The money receipts put on each fee (a cancelled receipt puts none). */
export function moneyOf(payments: readonly { status: "valid" | "cancelled"; allocations: readonly { lineId: string; amount: number; off: number }[] }[]): Money {
  const money: Money = new Map();
  for (const payment of payments) {
    if (payment.status !== "valid") continue;
    for (const a of payment.allocations) {
      const now = moneyOn(money, a.lineId);
      money.set(a.lineId, { paid: toR(toP(now.paid) + toP(a.amount)), off: toR(toP(now.off) + toP(a.off)) });
    }
  }
  return money;
}

/**
 * How a student's discount falls on the fees: over the yearly fee's instalments (every fee when there is no yearly one), in proportion to their
 * amounts and never more than is still unpaid on each, so it stays put after the discounted amounts are paid.
 */
export function discountShares(lines: Line[], money: Money, discount: Discount | null): Map<string, number> {
  const got = new Map<string, number>();
  if (!discount || discount.value <= 0) return got;
  const yearly = lines.filter((l) => l.kind === "yearly");
  const base = sortLines(yearly.length > 0 ? yearly : lines);
  const asked = discount.mode === "percent" ? Math.round((toR(sumP(base)) * discount.value) / 100) * 100 : toP(discount.value);
  const room = new Map(base.map((l) => [l.id, Math.max(0, toP(l.amount) - toP(moneyOn(money, l.id).paid) - toP(moneyOn(money, l.id).off))]));
  const free = (l: Line) => room.get(l.id)! - (got.get(l.id) ?? 0);
  let left = Math.min(asked, [...room.values()].reduce((s, v) => s + v, 0));
  let active = base.filter((l) => free(l) > 0);
  while (left > 0 && active.length > 0) {
    const parts = splitBy(toR(left), active.map((l) => l.amount));
    let given = 0;
    active.forEach((l, i) => {
      const part = Math.min(toP(parts[i]), free(l), left - given);
      got.set(l.id, (got.get(l.id) ?? 0) + part);
      given += part;
    });
    if (given === 0) break;
    left -= given;
    active = active.filter((l) => free(l) > 0);
  }
  return new Map([...got].map(([id, paise]) => [id, toR(paise)]));
}

/**
 * The account as it stands on a day: each fee with its discount, what is paid, what is due and where it stands. A fee dated before the student
 * joined is due, never late.
 */
export function figure(lines: Line[], money: Money, discount: Discount | null, today: string, joinedOn: string) {
  const shares = discountShares(lines, money, discount);
  const views: LineView[] = sortLines(lines).map((line) => {
    const { paid, off } = moneyOn(money, line.id);
    const own = shares.get(line.id) ?? 0;
    const net = toR(Math.max(0, toP(line.amount) - toP(own) - toP(off)));
    const due = toR(Math.max(0, toP(net) - toP(paid)));
    const beforeJoining = line.dueDate < joinedOn;
    const status: LineStatus = due <= 0 ? "paid" : beforeJoining || line.dueDate === today ? "due" : line.dueDate > today ? "upcoming" : "late";
    return { ...line, discount: own, off, net, paid, due, status };
  });
  const add = (pick: (v: LineView) => number) => toR(views.reduce((s, v) => s + toP(pick(v)), 0));
  return {
    lines: views,
    totals: {
      total: add((v) => v.net),
      discount: add((v) => v.discount + v.off),
      paid: add((v) => v.paid),
      due: add((v) => v.due),
      dueNow: add((v) => (v.status === "due" || v.status === "late" ? v.due : 0)),
      late: add((v) => (v.status === "late" ? v.due : 0)),
    },
  };
}

/** Where a payment goes: the oldest fee still unpaid first. */
export function allocate(views: LineView[], amount: number): Allocation[] {
  let left = toP(amount);
  const out: Allocation[] = [];
  for (const v of sortLines(views)) {
    if (left <= 0) break;
    const part = Math.min(left, toP(v.due));
    if (part <= 0) continue;
    out.push({ lineId: v.id, name: v.name, amount: toR(part), off: 0 });
    left -= part;
  }
  return out;
}

/** The class's discount for paying at once, offered only while nothing of the yearly fee is paid (the last day is checked with the payment). */
export function onceOffer(fullPay: { percent: number; lastDay: string; itemIds: string[] } | null, items: StructureCalc["items"], views: LineView[]): Offer | null {
  if (!fullPay) return null;
  const yearly = views.filter((v) => v.kind === "yearly");
  if (yearly.length === 0 || yearly.some((v) => v.paid > 0 || v.off > 0)) return null;
  const due = yearly.reduce((s, v) => s + toP(v.due), 0);
  const all = items.filter((i) => i.group === "yearly");
  const chosen = fullPay.itemIds.length === 0 ? all : all.filter((i) => fullPay.itemIds.includes(i.id));
  const share = sumP(all) === 0 ? 0 : sumP(chosen) / sumP(all);
  const off = Math.round((toR(due) * fullPay.percent * share) / 100);
  if (off <= 0 || toP(off) >= due) return null;
  return { percent: fullPay.percent, lastDay: fullPay.lastDay, yearly: toR(due), off, pay: toR(due - toP(off)) };
}

/** A payment of the whole yearly fee at once: every instalment settled with its part of the discount, anything over goes to the other fees. */
export function allocateOnce(views: LineView[], offer: Offer, amount: number): Allocation[] {
  const yearly = views.filter((v) => v.kind === "yearly" && v.due > 0);
  const offs = splitBy(offer.off, yearly.map((v) => v.due));
  const rows = yearly.map((v, i) => ({ lineId: v.id, name: v.name, amount: toR(toP(v.due) - toP(offs[i])), off: offs[i] }));
  return [...rows, ...allocate(views.filter((v) => v.kind !== "yearly"), toR(toP(amount) - toP(offer.pay)))];
}

export interface OwnRow {
  id?: string;
  name: string;
  dueDate: string;
  amount: number;
}

/** The student's fees as the school writes them. A fee with money on it stays, and never asks less than is paid on it. */
export function customLines(existing: Line[], money: Money, rows: OwnRow[], today: string, newId: () => string) {
  const problems: { path: string; message: string }[] = [];
  const lines: Line[] = rows.map((row, i) => {
    const old = row.id ? existing.find((l) => l.id === row.id) : undefined;
    if (row.id && !old) problems.push({ path: `lines.${i}.id`, message: "That fee is no longer there. Open the page again." });
    if (!old) return { id: newId(), kind: "own", itemId: null, name: row.name, dueDate: row.dueDate, amount: row.amount, optional: false, since: today };
    const on = moneyOn(money, old.id);
    const least = toR(toP(on.paid) + toP(on.off));
    if (toP(row.amount) < toP(least)) problems.push({ path: `lines.${i}.amount`, message: `${rupees(least)} is already paid on this fee` });
    const same = old.amount === row.amount && old.dueDate === row.dueDate;
    return { ...old, name: row.name, dueDate: row.dueDate, amount: row.amount, since: same ? old.since : today };
  });
  for (const old of existing) {
    if (hasMoney(money, old.id) && !rows.some((r) => r.id === old.id)) problems.push({ path: "lines", message: `${old.name} has money paid on it, so it stays` });
  }
  return { problems, lines: sortLines(lines) };
}

/** A final figure for a student: every fee is brought down to what was paid on it, and what is still to be taken is one fee, due today. */
export function settleLines(existing: Line[], money: Money, total: number, today: string, newId: () => string): Line[] {
  const kept = existing.filter((l) => hasMoney(money, l.id)).map((l) => ({ ...l, amount: toR(toP(moneyOn(money, l.id).paid) + toP(moneyOn(money, l.id).off)) }));
  const paid = kept.reduce((s, l) => s + toP(moneyOn(money, l.id).paid), 0);
  const rest = toR(toP(total) - paid);
  // Of the yearly fee's kind: should the student come back, money paid on it counts towards that year's fee.
  if (rest > 0) kept.push({ id: newId(), kind: "yearly", itemId: null, name: SETTLEMENT_NAME, dueDate: today, amount: rest, optional: false, since: today });
  return sortLines(kept);
}

/** The months ("2026-04") a student who is leaving can be charged to: from the session's first (or the month they joined) to its last. */
export function monthsOfLeaving(session: { startDate: string; endDate: string }, joinedOn: string): string[] {
  const end = session.endDate.slice(0, 7);
  const from = (joinedOn > session.startDate ? joinedOn : session.startDate).slice(0, 7);
  return monthsBetween(from > end ? end : from, end);
}

/** Every month from one to another, both counted. */
function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let [year, month] = from.split("-").map(Number); out.length < 36; month++) {
    if (month > 12) [year, month] = [year + 1, 1];
    const at = `${year}-${String(month).padStart(2, "0")}`;
    if (at > to) break;
    out.push(at);
  }
  return out;
}

/**
 * What a student leaving in the month `upTo` is asked for the session (the school may decide another figure): the yearly fee for the months
 * they studied, the leaving month in full; every admission fee; and every other fee that had fallen due by the end of that month. Worked from
 * what is asked after discounts, in whole rupees for a part of the year.
 */
export function leavingFee(lines: LineView[], session: { startDate: string; endDate: string }, joinedOn: string, upTo: string) {
  const sessionMonths = monthsBetween(session.startDate.slice(0, 7), session.endDate.slice(0, 7)).length;
  const monthsCharged = monthsOfLeaving(session, joinedOn).filter((m) => m <= upTo).length;
  const parts: { name: string; amount: number }[] = [];
  const yearly = toR(lines.filter((l) => l.kind === "yearly").reduce((sum, l) => sum + toP(l.net), 0));
  if (yearly > 0) {
    const amount = monthsCharged >= sessionMonths ? yearly : Math.round((yearly * monthsCharged) / sessionMonths);
    parts.push({ name: `Yearly fee (${monthsCharged} of ${sessionMonths} months)`, amount });
  }
  for (const line of lines) {
    if (line.kind === "yearly" || line.net <= 0) continue;
    if (line.kind === "admission" || line.dueDate.slice(0, 7) <= upTo) parts.push({ name: line.name, amount: line.net });
  }
  return { monthsCharged, sessionMonths, parts, total: sumOf(parts) };
}
