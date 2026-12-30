import { equalSplit, type FeeGroup } from "../constants";

/**
 * The sums of a student's fee account (docs/fees.md), without a database. Days are written "2026-04-10" (they compare as text); money is
 * rupees, worked out in paise so nothing is lost.
 */

/** What a fee on an account is: from a group of the class's fees, or one the school wrote for this student ("own"). */
export type LineKind = FeeGroup | "own" | "fine" | "bus" | "previous";
/**
 * Fees the software writes (a late fine, a month of the bus fee, an earlier session's due moved in): not the class's, not changed by hand in
 * Change fees.
 */
export const isSystemLine = (l: { kind: LineKind }) => l.kind === "fine" || l.kind === "bus" || l.kind === "previous";
/** The name of an earlier session's due moved into this one (2026-12-27, owner). */
export const previousName = (yearName: string) => `Previous year's due (${yearName})`;
/** One fee a student owes: an instalment of the yearly fee, a separate or admission fee, or one of the student's own. */
export interface Line {
  id: string;
  kind: LineKind;
  /** The class's fee it came from (not for an instalment, or a student's own fee). For a late fine: the fee it is for. */
  itemId: string | null;
  name: string;
  dueDate: string;
  amount: number;
  /** A separate fee only some students take, chosen for this one. */
  optional: boolean;
  /** The day this fee came into force for the student. */
  since: string;
  /** A late fine the cashier added by hand with a payment: the school's automatic rule never changes or drops it (2026-12-22). */
  manual?: boolean;
  /** Who put that fine on (their name): shown to the school, never to the family. */
  addedBy?: string;
  /** For an earlier session's due moved in: the move's key (services/dues.ts). */
  key?: string;
}
/**
 * What receipts have put on each fee: money paid, and the discount given for paying at once. `moved`: what of it was left unpaid and moved
 * into a later session (no money; the fee is settled here).
 */
export type Money = Map<string, { paid: number; off: number; moved?: number }>;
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
/**
 * One fee a concession is on (2026-12-27, owner: "kis fee mein concession, ya overall"). `key` is "yearly:<name>" for a fee of the class's
 * yearly fee (it falls on the instalments, by `share`: that fee's part of the whole yearly fee), "yearly:*" for the yearly fee as one, or
 * "fee:<name>" for another fee of the account by its name (admission, separate, the student's own). `value`: the rupees on it for an
 * amount (a percent is the concession's own `value`, the same on every fee).
 */
export interface DiscountPart {
  key: string;
  name: string;
  value: number;
  share?: number | null;
}
export const YEARLY_ALL = "yearly:*";
/** A yearly fee's part of the class's whole yearly fee (all of it, for the only one). */
export const shareOf = (item: { amount: number }, items: readonly { amount: number }[]): number => (items.length > 1 ? toP(item.amount) / sumP(items) : 1);
export const yearlyKeyOf = (name: string) => `yearly:${nameKeyOf(name)}`;
export const feeKeyOf = (name: string) => `fee:${nameKeyOf(name)}`;
/** The fees of the account a concession part falls on: the yearly instalments, or the fees of that name (never a fine, the bus, an earlier due). */
export const linesOfPart = <T extends Pick<Line, "kind" | "name">>(lines: readonly T[], key: string): T[] =>
  key.startsWith("yearly:") ? lines.filter((l) => l.kind === "yearly") : lines.filter((l) => !isSystemLine(l) && l.kind !== "yearly" && feeKeyOf(l.name) === key);

/** A fee a concession can be given on, as the Concession window lists it: the yearly fee by the class's fees, then every other fee by name. */
export interface ConcessionHead {
  key: string;
  name: string;
  kind: LineKind;
  /** The whole of it this session (for a yearly fee: its part of the instalments). */
  amount: number;
  share: number | null;
}

/**
 * The fees of an account a concession can be on. `yearlyItems`: the class's yearly fees at this student's amounts (new or old): each is a
 * head of its own, its part of the instalments by its amount; without them (fees the school wrote) the yearly fee is one head.
 */
export function concessionHeads(lines: readonly Line[], yearlyItems: readonly { name: string; amount: number }[]): ConcessionHead[] {
  const heads: ConcessionHead[] = [];
  const yearly = lines.filter((l) => l.kind === "yearly");
  if (yearly.length > 0) {
    const total = sumP(yearly);
    const items = yearlyItems.filter((i) => i.amount > 0);
    const sum = items.reduce((s, i) => s + toP(i.amount), 0);
    if (items.length > 1 && sum > 0) {
      let given = 0;
      items.forEach((item, i) => {
        const share = toP(item.amount) / sum;
        const part = i === items.length - 1 ? total - given : Math.round(total * share);
        given += part;
        heads.push({ key: yearlyKeyOf(item.name), name: item.name, kind: "yearly", amount: toR(part), share });
      });
    } else heads.push({ key: items.length === 1 ? yearlyKeyOf(items[0].name) : YEARLY_ALL, name: items.length === 1 ? items[0].name : "Yearly fee", kind: "yearly", amount: toR(total), share: 1 });
  }
  const seen = new Map<string, ConcessionHead>();
  for (const line of sortLines(lines.filter((l) => !isSystemLine(l) && l.kind !== "yearly"))) {
    const key = feeKeyOf(line.name);
    const held = seen.get(key);
    if (held) held.amount = toR(toP(held.amount) + toP(line.amount));
    else {
      const head = { key, name: line.name, kind: line.kind, amount: line.amount, share: null };
      seen.set(key, head);
      heads.push(head);
    }
  }
  return heads;
}

export interface Discount {
  mode: "percent" | "amount";
  value: number;
  /** The fees it is on (2026-12-27); none: an older discount, on the yearly fee (every fee when there is none). */
  parts?: readonly DiscountPart[] | null;
  /** A percent of the whole yearly fee ("total", the default), or of what was left of it to pay when it was given ("left"). */
  on?: "total" | "left";
  /** For "left": what was left of the yearly fee that day, so paying more later does not shrink the discount. */
  of?: number | null;
}
/** "moved": not paid in this session, moved into a later one (where it is asked again). */
export type LineStatus = "paid" | "upcoming" | "due" | "late" | "moved";
export interface LineView extends Line {
  discount: number;
  off: number;
  net: number;
  paid: number;
  moved: number;
  due: number;
  status: LineStatus;
}
export interface Allocation {
  lineId: string;
  name: string;
  amount: number;
  off: number;
}
/** A receipt as the purse reads it: `pending` is a cheque or a demand draft not cleared yet (it puts nothing on the fees). */
export interface Receipt {
  id: string;
  amount: number;
  status: "valid" | "cancelled";
  pending: boolean;
  allocations: readonly { lineId: string; amount: number; off: number }[];
}
export interface GivenBack {
  amount: number;
  fromAdvance: number;
  status: "valid" | "cancelled";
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
const sumP = (rows: readonly { amount: number }[]) => rows.reduce((total, r) => total + toP(r.amount), 0);
export const sumOf = (rows: readonly { amount: number }[]) => toR(sumP(rows));
export const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
export const nameKeyOf = (name: string) => name.toLowerCase().replace(/\s+/g, " ").trim();
const clamp = (day: string, startDate: string, endDate: string) => (day < startDate ? startDate : day > endDate ? endDate : day);

const KIND_ORDER: Record<LineKind, number> = { previous: -1, admission: 0, yearly: 1, separate: 2, own: 3, bus: 4, fine: 5 };
/**
 * An earlier session's due first of all (2026-12-27, owner: a payment goes on it first), then the admission fees (the owner, 2026-12-07:
 * registration and admission are taken first, at admission, even when an instalment fell due before the child joined), then the rest in the
 * order they fall due; on one day, the yearly fee, then the rest. A payment goes in this order.
 */
export const sortLines = <T extends { dueDate: string; kind: LineKind; name: string }>(rows: T[]): T[] =>
  [...rows].sort(
    (a, b) =>
      Number(b.kind === "previous") - Number(a.kind === "previous") ||
      Number(b.kind === "admission") - Number(a.kind === "admission") ||
      a.dueDate.localeCompare(b.dueDate) ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.name.localeCompare(b.name, undefined, { numeric: true })
  );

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
const movedOn = (money: Money, id: string) => moneyOn(money, id).moved ?? 0;
/** Money is on a fee, a discount was given on it for paying at once, or it was moved into a later session: it stays as it is. */
const hasMoney = (money: Money, id: string) => toP(moneyOn(money, id).paid) + toP(moneyOn(money, id).off) + toP(movedOn(money, id)) > 0;

/** The money of an account with what its session moved into a later one (2026-12-27, owner) put on the fees it settled. */
export function withMoved(money: Money, moves: readonly { allocations: readonly { lineId: string; amount: number }[] }[]): Money {
  if (moves.length === 0) return money;
  const out: Money = new Map(money);
  for (const move of moves) {
    for (const a of move.allocations) {
      const now = moneyOn(out, a.lineId);
      out.set(a.lineId, { ...now, moved: toR(toP(now.moved ?? 0) + toP(a.amount)) });
    }
  }
  return out;
}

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
  // A fee written for one student (money given back, asked again), a late fine or a bus fee is not the class's to take away.
  result.push(...left.filter((l) => locked(l) || l.kind === "own" || isSystemLine(l)));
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
  const room = new Map(lines.map((l) => [l.id, Math.max(0, toP(l.amount) - toP(moneyOn(money, l.id).paid) - toP(moneyOn(money, l.id).off) - toP(movedOn(money, l.id)))]));
  const percentOf = (paise: number) => Math.round((paise * discount.value) / 100 / 100) * 100;
  if (discount.parts && discount.parts.length > 0) {
    // A concession on chosen fees: the yearly fees' parts are added and fall on the instalments together; every other fee on its own lines.
    const yearly = sortLines(lines.filter((l) => l.kind === "yearly"));
    const yearlyWhole = discount.on === "left" && discount.of != null ? toP(discount.of) : sumP(yearly);
    let onYearly = 0;
    for (const part of discount.parts) {
      const own = sortLines(linesOfPart(lines, part.key));
      if (own.length === 0) continue;
      if (part.key.startsWith("yearly:")) {
        const share = part.share ?? 1;
        onYearly += discount.mode === "percent" ? percentOf(yearlyWhole * share) : Math.min(toP(part.value), Math.round(sumP(yearly) * share));
      } else spreadOver(got, own, discount.mode === "percent" ? percentOf(sumP(own)) : Math.min(toP(part.value), sumP(own)), room);
    }
    if (onYearly > 0) spreadOver(got, yearly, onYearly, room);
    return new Map([...got].map(([id, paise]) => [id, toR(paise)]));
  }
  const yearly = lines.filter((l) => l.kind === "yearly");
  // Never on a late fine or the bus fee.
  const base = sortLines(yearly.length > 0 ? yearly : lines.filter((l) => !isSystemLine(l)));
  const whole = discount.on === "left" && discount.of != null ? discount.of : toR(sumP(base));
  const asked = discount.mode === "percent" ? Math.round((whole * discount.value) / 100) * 100 : toP(discount.value);
  spreadOver(got, base, asked, room);
  return new Map([...got].map(([id, paise]) => [id, toR(paise)]));
}

/** `asked` paise over these fees by their amounts, never more than is still unpaid on each (`room`, less what is already given on it). */
function spreadOver(got: Map<string, number>, base: readonly Line[], asked: number, room: ReadonlyMap<string, number>) {
  const free = (l: Line) => room.get(l.id)! - (got.get(l.id) ?? 0);
  let left = Math.min(asked, base.reduce((s, l) => s + Math.max(0, free(l)), 0));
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
    const moved = movedOn(money, line.id);
    const due = toR(Math.max(0, toP(net) - toP(paid) - toP(moved)));
    const beforeJoining = line.dueDate < joinedOn;
    const settled: LineStatus = moved > 0 ? "moved" : "paid";
    const status: LineStatus = due <= 0 ? settled : beforeJoining || line.dueDate === today ? "due" : line.dueDate > today ? "upcoming" : "late";
    return { ...line, discount: own, off, net, paid, moved, due, status };
  });
  const add = (pick: (v: LineView) => number) => toR(views.reduce((s, v) => s + toP(pick(v)), 0));
  return {
    lines: views,
    totals: {
      total: add((v) => v.net),
      discount: add((v) => v.discount + v.off),
      paid: add((v) => v.paid),
      moved: add((v) => v.moved),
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

/** What of a receipt's money is on no fee: its part of the advance. */
export const leftoverOf = (r: Receipt) => (r.status === "valid" && !r.pending ? toR(toP(r.amount) - sumP(r.allocations)) : 0);

/**
 * The money of an account (2026-12-07, owner: extra money is kept as advance; a cheque counts when cleared). `received`: receipts counted (not
 * cancelled, not waiting to clear); `onFees`: what of it is on fees; `advance`: the rest, less what of the money given back came from it;
 * `pending`: cheques waiting; `refunded`: all money given back.
 */
export function purseOf(receipts: readonly Receipt[], givenBack: readonly GivenBack[]) {
  let received = 0;
  let onFees = 0;
  let pending = 0;
  for (const r of receipts) {
    if (r.status !== "valid") continue;
    if (r.pending) pending += toP(r.amount);
    else {
      received += toP(r.amount);
      onFees += sumP(r.allocations);
    }
  }
  const valid = givenBack.filter((g) => g.status === "valid");
  const fromAdvance = valid.reduce((s, g) => s + toP(g.fromAdvance), 0);
  return { received: toR(received), onFees: toR(onFees), advance: toR(received - onFees - fromAdvance), pending: toR(pending), refunded: toR(sumP(valid)), fromAdvance: toR(fromAdvance) };
}

/**
 * The advance put on the fees still unpaid, the oldest fee first, from the oldest receipt's money first, never more than `advance` (what is
 * left of it after money given back). The new allocations to add, receipt by receipt.
 */
export function placeAdvance(views: LineView[], receipts: readonly Receipt[], advance: number): Map<string, Allocation[]> {
  const out = new Map<string, Allocation[]>();
  const order = sortLines(views);
  const due = new Map(order.map((v) => [v.id, toP(v.due)]));
  let can = Math.min(toP(advance), [...due.values()].reduce((s, d) => s + d, 0));
  for (const r of receipts) {
    if (can <= 0) break;
    let take = Math.min(toP(leftoverOf(r)), can);
    const rows: Allocation[] = [];
    for (const v of order) {
      if (take <= 0) break;
      const part = Math.min(take, due.get(v.id)!);
      if (part <= 0) continue;
      rows.push({ lineId: v.id, name: v.name, amount: toR(part), off: 0 });
      due.set(v.id, due.get(v.id)! - part);
      take -= part;
      can -= part;
    }
    if (rows.length > 0) out.set(r.id, rows);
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

/** The student's fees as the school writes them. A fee with money on it stays, exactly as it is. */
export function customLines(all: Line[], money: Money, rows: OwnRow[], today: string, newId: () => string) {
  const problems: { path: string; message: string }[] = [];
  // Late fines and the bus fee are not written here: they stay as they are.
  const system = all.filter(isSystemLine);
  const existing = all.filter((l) => !isSystemLine(l));
  const lines: Line[] = rows.map((row, i) => {
    const old = row.id ? existing.find((l) => l.id === row.id) : undefined;
    if (row.id && !old) problems.push({ path: `lines.${i}.id`, message: "That fee is no longer there. Open the page again." });
    // A bus fee written by hand would be asked beside the Bus fee button's (2026-12-13, owner: it showed twice). One already there may stay.
    if (/^bus fee\b/i.test(row.name.trim()) && old?.name !== row.name) problems.push({ path: `lines.${i}.name`, message: "Add the bus fee with the Bus fee button" });
    if (!old) return { id: newId(), kind: "own", itemId: null, name: row.name, dueDate: row.dueDate, amount: row.amount, optional: false, since: today };
    // A fee with money on it, even part paid, stays exactly as it is: its name, its day and its amount (2026-12-07, owner).
    if (hasMoney(money, old.id)) {
      const changed = old.name !== row.name ? "name" : old.dueDate !== row.dueDate ? "dueDate" : toP(old.amount) !== toP(row.amount) ? "amount" : null;
      if (changed) problems.push({ path: `lines.${i}.${changed}`, message: "Money is paid on this fee, so it cannot be changed" });
    }
    const same = old.amount === row.amount && old.dueDate === row.dueDate;
    return { ...old, name: row.name, dueDate: row.dueDate, amount: row.amount, since: same ? old.since : today };
  });
  for (const old of existing) {
    if (hasMoney(money, old.id) && !rows.some((r) => r.id === old.id)) problems.push({ path: "lines", message: `${old.name} has money paid on it, so it stays` });
  }
  return { problems, lines: sortLines([...lines, ...system]) };
}

/**
 * How one student pays the yearly fee (2026-12-07, owner: a family may pay at once, in instalments or on days of its own). The yearly fee stays
 * what it is: a paid instalment stays as it is, one paid in part keeps what is on it (2026-12-27), and what is left of the yearly fee is placed on the days given.
 * The new instalments are numbered on from the ones kept; an instalment kept on its own day keeps its record. Every other fee stays.
 */
export function planLines(existing: Line[], money: Money, rows: { dueDate: string; amount: number }[], today: string, newId: () => string) {
  const problems: { path: string; message: string }[] = [];
  const yearly = existing.filter((l) => l.kind === "yearly");
  if (yearly.length === 0) return { problems: [{ path: "instalments", message: "This student has no yearly fee" }], lines: existing };
  // 2026-12-27 (owner: ₹1,000 paid of a yearly fee paid any time, the ₹9,500 left to be paid monthly): an instalment paid in part keeps only
  // what is on it, dated no later than today, and the rest of it is placed again with the unpaid ones.
  const settledOn = (l: Line) => toP(moneyOn(money, l.id).paid) + toP(moneyOn(money, l.id).off) + toP(movedOn(money, l.id));
  const cut = new Set<string>();
  const kept = yearly
    .filter((l) => hasMoney(money, l.id))
    .map((l) => {
      if (toP(l.amount) <= settledOn(l)) return l;
      cut.add(l.id);
      return { ...l, amount: toR(settledOn(l)), dueDate: l.dueDate > today ? today : l.dueDate, since: today };
    });
  const open = yearly.filter((l) => !hasMoney(money, l.id));
  const rest = sumP(yearly) - sumP(kept);
  if (sumP(rows) !== rest) problems.push({ path: "instalments", message: `The instalments add up to ${rupees(sumOf(rows))}, but ${rupees(toR(rest))} of the yearly fee is to be placed` });
  const all = kept.length + rows.length;
  const nameOf = (i: number) => (rows.length === 1 ? (kept.length === 0 ? "Yearly fee" : BALANCE_NAME) : `Instalment ${kept.length + i + 1} of ${all}`);
  // A part cut off, or a kept one whose number no longer fits ("Instalment 1 of 4" of 2): every instalment is numbered again by its day, so
  // the paid part comes first.
  const stale = kept.some((l) => {
    const of = /^Instalment \d+ of (\d+)$/.exec(l.name);
    return !!of && Number(of[1]) !== all;
  });
  const numbered = (lines: Line[]) => {
    if (cut.size === 0 && !stale) return lines;
    const ordered = [...lines].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return ordered.map((l, i) => ({ ...l, name: ordered.length === 1 ? "Yearly fee" : `Instalment ${i + 1} of ${ordered.length}` }));
  };
  const placed = [...rows]
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .map((row, i): Line => {
      const at = open.findIndex((l) => l.dueDate === row.dueDate);
      const old = at >= 0 ? open.splice(at, 1)[0] : null;
      const since = old && toP(old.amount) === toP(row.amount) ? old.since : today;
      return { id: old?.id ?? newId(), kind: "yearly", itemId: null, name: nameOf(i), dueDate: row.dueDate, amount: row.amount, optional: false, since };
    });
  return { problems, lines: sortLines([...existing.filter((l) => l.kind !== "yearly"), ...numbered([...kept, ...placed])]) };
}

/**
 * A final figure for a student: every fee is brought down to what was paid on it, and what is still to be taken is one fee, due today. An
 * earlier session's due moved in is not this session's to decide (2026-12-27): it stays as it is, outside the figure, as an earlier year's did.
 */
export function settleLines(existing: Line[], money: Money, total: number, today: string, newId: () => string): Line[] {
  const previous = existing.filter((l) => l.kind === "previous");
  // What was moved into a later session counts as settled here, as money paid does.
  const kept = existing.filter((l) => l.kind !== "previous" && hasMoney(money, l.id)).map((l) => ({ ...l, amount: toR(toP(moneyOn(money, l.id).paid) + toP(moneyOn(money, l.id).off) + toP(movedOn(money, l.id))) }));
  const paid = kept.reduce((s, l) => s + toP(moneyOn(money, l.id).paid) + toP(movedOn(money, l.id)), 0);
  const rest = toR(toP(total) - paid);
  // Of the yearly fee's kind: should the student come back, money paid on it counts towards that year's fee.
  if (rest > 0) kept.push({ id: newId(), kind: "yearly", itemId: null, name: SETTLEMENT_NAME, dueDate: today, amount: rest, optional: false, since: today });
  return sortLines([...previous, ...kept]);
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
    // An earlier session's due moved in is asked apart, in full (2026-12-27).
    if (line.kind === "yearly" || line.kind === "previous" || line.net <= 0) continue;
    if (line.kind === "admission" || line.dueDate.slice(0, 7) <= upTo) parts.push({ name: line.name, amount: line.net });
  }
  return { monthsCharged, sessionMonths, parts, total: sumOf(parts) };
}

// ---- the bus fee (2026-12-07, owner: "on karna h to kuch maheene, ya yearly pure saal") ------------------------------------------------------
/** The bus fee of one student: so much a month for the months chosen, or one sum for the whole year on one day. */
export type BusChoice = { way: "months"; amount: number; months: string[] } | { way: "year"; amount: number; dueDate: string };
export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const busMonthName = (month: string) => `Bus fee: ${monthName(month)}`;
export const BUS_YEAR_NAME = "Bus fee for the year";
/** A month of the bus fee is due on the 10th (inside the session). */
export const BUS_DUE_DAY = 10;
/** The months of a session ("2026-04" to "2027-03"). */
export const monthsOf = (session: { startDate: string; endDate: string }) => monthsBetween(session.startDate.slice(0, 7), session.endDate.slice(0, 7));
const busDay = (month: string, session: { startDate: string; endDate: string }) => {
  const day = `${month}-${String(BUS_DUE_DAY).padStart(2, "0")}`;
  return day < session.startDate ? session.startDate : day > session.endDate ? session.endDate : day;
};

/**
 * A student's bus fee lines for the choice made (null: off). A month or the year with money on it stays exactly as it is, whatever is chosen
 * (switched off, the bus fee already paid is not undone); the unpaid ones are written again. A year's bus fee with money on it cannot become
 * months (it would be asked twice).
 */
export function busLines(all: Line[], money: Money, choice: BusChoice | null, session: { startDate: string; endDate: string }, today: string, newId: () => string) {
  const problems: { path: string; message: string }[] = [];
  const bus = all.filter((l) => l.kind === "bus");
  const paid = bus.filter((l) => hasMoney(money, l.id));
  const open = bus.filter((l) => !hasMoney(money, l.id));
  const wanted = !choice
    ? []
    : choice.way === "year"
      ? [{ name: BUS_YEAR_NAME, dueDate: choice.dueDate, amount: choice.amount }]
      : choice.months.map((m) => ({ name: busMonthName(m), dueDate: busDay(m, session), amount: choice.amount }));
  const paidYear = paid.find((l) => l.name === BUS_YEAR_NAME);
  if (paidYear && choice?.way === "months") problems.push({ path: "bus.way", message: "The bus fee for the year has money paid on it, so it stays for the year" });
  if (paidYear && choice?.way === "year" && (toP(paidYear.amount) !== toP(choice.amount) || paidYear.dueDate !== choice.dueDate)) {
    problems.push({ path: "bus.amount", message: "Money is paid on the bus fee for the year, so it cannot be changed" });
  }
  const placed: Line[] = [];
  for (const w of wanted) {
    if (paid.some((l) => l.name === w.name)) continue;
    const old = open.find((l) => l.name === w.name);
    if (old) placed.push({ ...old, dueDate: w.dueDate, amount: w.amount, since: toP(old.amount) === toP(w.amount) && old.dueDate === w.dueDate ? old.since : today });
    else placed.push({ id: newId(), kind: "bus", itemId: null, name: w.name, dueDate: w.dueDate, amount: w.amount, optional: false, since: today });
  }
  return { problems, lines: sortLines([...all.filter((l) => l.kind !== "bus"), ...paid, ...placed]) };
}

// ---- late fines (2026-12-07, owner: optional; by the day, the month or the year) ---------------------------------------------------------
export interface FineRule {
  per: "day" | "month" | "year";
  /** Rupees for each day, month or year late. */
  amount: number;
  /** Days after the due date before the fine starts. */
  graceDays: number;
  /** The most one fee's fine can be; null: no limit. */
  max: number | null;
}
const DAY_MS = 86_400_000;
const daysFrom = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const fineName = (feeName: string) => `Late fine: ${feeName}`;

/**
 * The fine a fee has earned, counted from the day after its due date and the days of grace, up to the day it was paid (today while unpaid): each
 * day, each month begun (30 days) or each year begun (365 days) costs the amount, never more than the most.
 */
export function fineFor(rule: FineRule, dueDate: string, upTo: string): number {
  const late = daysFrom(dueDate, upTo) - rule.graceDays;
  if (late <= 0) return 0;
  const units = rule.per === "day" ? late : rule.per === "month" ? Math.ceil(late / 30) : Math.ceil(late / 365);
  const fine = units * toP(rule.amount);
  return toR(rule.max != null ? Math.min(fine, toP(rule.max)) : fine);
}

/**
 * The account's fees with its late fines as they stand today: one fine for each fee paid late or still unpaid after its date (not for a fee
 * dated before the student joined), kept on the fee it is for (`itemId`). A fine never falls below the money on it; a waived fine is only what
 * was paid of it; with the fine switched off, only fines with money on them stay.
 */
export function withFines(lines: Line[], ctx: { views: LineView[]; money: Money; rule: FineRule | null; paidDays: Map<string, string>; waived: ReadonlySet<string>; today: string; joinedOn: string; newId: () => string }): Line[] {
  const fees = lines.filter((l) => l.kind !== "fine");
  const fines = lines.filter((l) => l.kind === "fine" && !l.manual);
  const byHand = lines.filter((l) => l.kind === "fine" && l.manual);
  // A fine never falls below what was paid of it, or moved of it into a later session.
  const floor = (l: Line) => toR(toP(moneyOn(ctx.money, l.id).paid) + toP(moneyOn(ctx.money, l.id).off) + toP(movedOn(ctx.money, l.id)));
  const out: Line[] = [];
  const used = new Set<string>();
  // No fine on an earlier session's due moved in (2026-12-27, my choice, told to the owner).
  for (const v of ctx.views.filter((x) => x.kind !== "fine" && x.kind !== "previous")) {
    const old = fines.find((f) => f.itemId === v.id);
    if (old) used.add(old.id);
    // The cashier already put a late fee on this fee by hand: the rule adds none beside it.
    if (!old && byHand.some((f) => f.itemId === v.id)) continue;
    let amount = 0;
    // A fee moved into a later session is asked there: its fine here does not grow any more.
    if (ctx.rule && v.dueDate >= ctx.joinedOn && v.net > 0 && !ctx.waived.has(v.id) && v.moved <= 0) {
      const paidDay = v.status === "paid" ? (ctx.paidDays.get(v.id) ?? ctx.today) : ctx.today;
      amount = fineFor(ctx.rule, v.dueDate, paidDay < ctx.today ? paidDay : ctx.today);
    }
    if (old) amount = Math.max(amount, floor(old));
    if (amount <= 0) continue;
    const name = fineName(v.name);
    const dueDate = addDays(v.dueDate, (ctx.rule?.graceDays ?? 0) + 1);
    out.push(old ? { ...old, name, amount } : { id: ctx.newId(), kind: "fine", itemId: v.id, name, dueDate, amount, optional: false, since: ctx.today });
  }
  // A fine whose fee is gone stays only for the money on it.
  for (const f of fines.filter((x) => !used.has(x.id) && floor(x) > 0)) out.push({ ...f, amount: floor(f) });
  // A fine put on by hand stays as it was; one the school let go is only what was paid of it.
  const feeIds = new Set(fees.map((l) => l.id));
  for (const f of byHand) {
    // One whose fee is gone (the school changed the fees) stays only for the money on it, as an automatic fine does.
    const kept = !f.itemId || !feeIds.has(f.itemId) || ctx.waived.has(f.itemId) ? floor(f) : f.amount;
    if (kept > 0) out.push({ ...f, amount: kept });
  }
  return sortLines([...fees, ...out]);
}

/** What a family is asked for next: what is due already, and the earliest date still to come with what falls due on it. */
export function dueNext(lines: Pick<LineView, "name" | "dueDate" | "due" | "status">[]) {
  const owed = lines.filter((l) => l.due > 0);
  const later = owed.filter((l) => l.status === "upcoming");
  const date = later.map((l) => l.dueDate).sort()[0];
  const on = later.filter((l) => l.dueDate === date);
  return {
    now: sumOf(owed.filter((l) => l.status !== "upcoming").map((l) => ({ amount: l.due }))),
    next: date ? { date, amount: sumOf(on.map((l) => ({ amount: l.due }))), names: on.map((l) => l.name) } : null,
  };
}
