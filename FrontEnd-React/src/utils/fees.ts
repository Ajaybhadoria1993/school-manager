import { FEE_NAMES, MORE_FEE_NAMES } from "../constants/fees";
import type { ClassFees, DiscountOn, FeeGroup, LineStatus, PlanType, StudentType } from "../types";
import { formatDay } from "./academicYear";

/** The names offered for a fee: the ones already known here first, then the usual ones, each once. A name another row has is left out. */
export function feeNameChoices(known: readonly string[], taken: readonly string[]): string[] {
  const seen = new Set(taken.map((n) => n.trim().toLowerCase()));
  return [...known, ...Object.values(FEE_NAMES).flat(), ...MORE_FEE_NAMES].filter((name) => {
    const key = name.trim().toLowerCase();
    // An instalment is a part of the yearly fee, not a fee to add.
    if (!key || seen.has(key) || /^instalment \d+ of \d+$/.test(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 1200 -> "₹1,200"; 1200.5 -> "₹1,200.50" (paise only when there are some). */
/**
 * A new payment key (a random UUID). `crypto.randomUUID` exists only on https and localhost; a school opening the app by its
 * Wi-Fi address has `getRandomValues` only.
 */
export function newPaymentKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}

export function rupees(amount: number): string {
  const whole = Number.isInteger(amount);
  return `${amount < 0 ? "-" : ""}₹${Math.abs(amount).toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** An amount in a card is written in full, with the paise (2026-12-12, owner's picture); any other word stays as it is. The app does the same. */
export const fullAmount = (text: string): string => (/^-?₹[\d,]+$/.test(text) ? `${text}.00` : text);

/**
 * An amount split into `count` instalments: equal whole rupees, the last one taking what is left over (21,001 in four is 5,250, 5,250, 5,250 and
 * 5,251). The server splits the same way (fees/constants.ts).
 */
export function equalSplit(total: number, count: number): number[] {
  const paise = Math.round(total * 100);
  const step = paise >= count * 100 ? 100 : 1;
  const each = Math.floor(paise / count / step) * step;
  return Array.from({ length: count }, (_, i) => (i < count - 1 ? each : paise - each * (count - 1)) / 100);
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-11" -> "November 2026". */
export const monthLabel = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** What a fee asks of a new student, or of an old one. */
/** Every month of a session, "2026-04" to "2027-03". */
export function monthsOf(startDate: string, endDate: string): string[] {
  const out: string[] = [];
  const end = endDate.slice(0, 7);
  for (let [y, m] = startDate.slice(0, 7).split("-").map(Number); out.length < 36; m++) {
    if (m > 12) [y, m] = [y + 1, 1];
    const at = `${y}-${String(m).padStart(2, "0")}`;
    if (at > end) break;
    out.push(at);
  }
  return out;
}
/** The name of a month's bus fee, as the server writes it. */
export const busMonthName = (month: string) => `Bus fee: ${monthLabel(month)}`;
export const BUS_YEAR_NAME = "Bus fee for the year";

export const amountFor = (fee: { amount: number; oldAmount: number }, who: StudentType) => (who === "old" ? fee.oldAmount : fee.amount);
/** The other kind of student. */
/** A class's fees of one kind, as `who` pays them; fees paid only if wanted are left out, as in the totals. */
export const sumOf = (c: ClassFees, group: FeeGroup, who: StudentType) => c.items.filter((i) => i.group === group && !i.optional).reduce((t, i) => t + amountFor(i, who), 0);

/** "2026-11-28T08:30:00Z" -> its day in India, as the app writes days ("28 Nov 2026"). */
export const dayInIndia = (iso: string) => formatDay(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(iso)));

export const otherType = (who: StudentType): StudentType => (who === "new" ? "old" : "new");

const MONTHS_BETWEEN: Record<Exclude<PlanType, "custom" | "anytime">, number> = { monthly: 1, quarterly: 3, half_yearly: 6, once: 12 };

/**
 * The due dates a way of paying starts with: the 10th of the first month of each period, never outside the session ("2026-04-10"). Any time in
 * the session: its one day is the session's last, as the server writes it.
 */
export function planDates(type: Exclude<PlanType, "custom">, startDate: string, endDate: string): string[] {
  if (type === "anytime") return [endDate];
  const [year, month] = startDate.split("-").map(Number);
  const out: string[] = [];
  for (let after = 0; after < 12; after += MONTHS_BETWEEN[type]) {
    const tenth = new Date(Date.UTC(year, month - 1 + after, 10)).toISOString().slice(0, 10);
    const day = tenth < startDate ? startDate : tenth;
    if (day > endDate) break;
    out.push(day);
  }
  return out;
}

type PlanLine = { kind: string; name: string; dueDate: string; amount: number; paid: number; off: number; moved?: number };
const WAYS: readonly Exclude<PlanType, "custom">[] = ["monthly", "quarterly", "half_yearly", "once", "anytime"];

/** A yearly fee that is paid any time in the session (2026-12-27, owner): one amount, due on the session's last day, never late before it. */
export const isAnytime = (line: { kind: string; dueDate: string }, year: { endDate: string }) => line.kind === "yearly" && line.dueDate === year.endDate;

/**
 * How one student pays the yearly fee (2026-12-07, owner), as the server sees it (fees `planLines`): paid instalments are kept; one paid in
 * part keeps only what is on it, dated no later than today (2026-12-27, owner: ₹1,000 paid of a yearly fee paid any time, the ₹9,500 left
 * to be paid monthly); the rest of the yearly fee is placed again. `rowsOf` gives a way of paying's days after the last kept one (today when
 * none is left), the rest split equally; `type` is the way the student's open instalments follow, else Custom.
 */
export function studentPlan<T extends PlanLine>(lines: readonly T[], year: { startDate: string; endDate: string }, today: string) {
  const yearly = lines.filter((l) => l.kind === "yearly");
  const settled = (l: T) => Math.round((l.paid + l.off + (l.moved ?? 0)) * 100);
  const kept = yearly
    .filter((l) => settled(l) > 0)
    .map((l) => (Math.round(l.amount * 100) > settled(l) ? { ...l, amount: settled(l) / 100, dueDate: l.dueDate > today ? today : l.dueDate } : l));
  const rest = (yearly.reduce((sum, l) => sum + Math.round(l.amount * 100), 0) - kept.reduce((sum, l) => sum + Math.round(l.amount * 100), 0)) / 100;
  const after = kept.reduce((day, l) => (l.dueDate > day ? l.dueDate : day), "");
  const datesOf = (type: Exclude<PlanType, "custom">) => planDates(type, year.startDate, year.endDate).filter((d) => d > after);
  const rowsOf = (type: Exclude<PlanType, "custom">) => {
    let dates = datesOf(type);
    if (dates.length === 0) dates = [today < year.startDate ? year.startDate : today > year.endDate ? year.endDate : today];
    const amounts = equalSplit(rest, dates.length);
    return dates.map((dueDate, i) => ({ dueDate, amount: amounts[i] }));
  };
  // What is still to place, as it stands: the open instalments, and what is left of one paid in part on its own day (Any time: on the
  // session's last day, so the window opens on Any time with that rest).
  const left = new Map<string, number>();
  for (const l of yearly) {
    const owed = Math.round(l.amount * 100) - settled(l);
    if (owed > 0) left.set(l.dueDate, (left.get(l.dueDate) ?? 0) + owed);
  }
  const rows = [...left].sort(([a], [b]) => a.localeCompare(b)).map(([dueDate, paise]) => ({ dueDate, amount: paise / 100 }));
  const same = (dates: string[]) => dates.length === rows.length && dates.every((d, i) => d === rows[i].dueDate);
  const type: PlanType = WAYS.find((way) => same(datesOf(way))) ?? "custom";
  return { kept, rest, rows, type, rowsOf };
}

/** An amount (paise) split by weights, in whole rupees where they fit, the last taking what is left: the server's `splitBy`. */
function splitPaise(all: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum === 0) return equalSplit(all / 100, weights.length).map((r) => Math.round(r * 100));
  const step = all >= weights.length * 100 ? 100 : 1;
  let given = 0;
  return weights.map((weight, i) => {
    if (i === weights.length - 1) return all - given;
    const part = Math.floor((all * weight) / sum / step) * step;
    given += part;
    return part;
  });
}

type DiscountLine = { id: string; kind: string; name: string; dueDate: string; amount: number; paid: number; off: number };

/**
 * What a discount does to a student's fees (2026-12-07, owner: show what is paid, what is left, and how much less each instalment left asks),
 * as the server works it out (fees `discountShares`): it falls on the yearly fee (every fee when there is none), never on what is paid, spread
 * over the unpaid instalments by their amounts. A percent is of the whole yearly fee, or of what is left of it (`on: "left"`).
 */
export function discountPlan<T extends DiscountLine>(lines: readonly T[], discount: { mode: "percent" | "amount"; value: number; on: DiscountOn }) {
  const p = (n: number) => Math.round(n * 100);
  const yearly = lines.filter((l) => l.kind === "yearly");
  const base = yearly.length > 0 ? yearly : [...lines];
  const room = new Map(base.map((l) => [l.id, Math.max(0, p(l.amount) - p(l.paid) - p(l.off))]));
  const whole = base.reduce((s, l) => s + p(l.amount), 0);
  const left = [...room.values()].reduce((s, v) => s + v, 0);
  const value = Number.isFinite(discount.value) && discount.value > 0 ? discount.value : 0;
  const asked = discount.mode === "percent" ? Math.round((((discount.on === "left" ? left : whole) / 100) * value) / 100) * 100 : p(value);
  const got = new Map<string, number>();
  const free = (l: T) => room.get(l.id)! - (got.get(l.id) ?? 0);
  let rest = Math.min(asked, left);
  let active = base.filter((l) => free(l) > 0);
  while (rest > 0 && active.length > 0) {
    const parts = splitPaise(rest, active.map((l) => p(l.amount)));
    let given = 0;
    active.forEach((l, i) => {
      const part = Math.min(parts[i], free(l), rest - given);
      got.set(l.id, (got.get(l.id) ?? 0) + part);
      given += part;
    });
    if (given === 0) break;
    rest -= given;
    active = active.filter((l) => free(l) > 0);
  }
  const off = [...got.values()].reduce((s, v) => s + v, 0);
  const r = (paise: number) => paise / 100;
  return {
    /** The fees it falls on: the yearly fee, or every fee. */
    yearly: yearly.length > 0,
    whole: r(whole),
    paid: r(whole - left),
    left: r(left),
    off: r(off),
    after: r(left - off),
    tooMuch: asked > left,
    rows: base.filter((l) => room.get(l.id)! > 0).map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, left: r(room.get(l.id)!), off: r(got.get(l.id) ?? 0), after: r(room.get(l.id)! - (got.get(l.id) ?? 0)) })),
  };
}

type ConcessionLine = DiscountLine & { moved?: number };

/**
 * A concession in words: "10% on Tuition fee, Exam fee", "Tuition fee ₹2,000, Exam fee ₹500"; an older discount: "10%" / "₹2,000" (on the
 * yearly fee), "10% of ₹11,000 left".
 */
export function concessionText(d: { mode: "percent" | "amount"; value: number; on?: DiscountOn; of?: number | null; parts?: readonly { key?: string; name: string; value: number }[] | null }) {
  const left = d.on === "left" && d.of != null ? ` of ${rupees(d.of)} left` : "";
  if (!d.parts || d.parts.length === 0) return d.mode === "percent" ? `${d.value}%${left}` : rupees(d.value);
  if (d.mode === "amount") return d.parts.map((p) => `${p.name} ${rupees(p.value)}`).join(", ");
  // "Of what is left" is of the yearly fee only: said beside its yearly fees, not of every fee.
  const yearly = d.parts.filter((p) => p.key?.startsWith("yearly:"));
  const others = d.parts.filter((p) => !p.key?.startsWith("yearly:"));
  const names = left && yearly.length > 0 ? [`${yearly.map((p) => p.name).join(", ")} (${left.trim()})`, ...others.map((p) => p.name)] : d.parts.map((p) => p.name);
  return `${d.value}% on ${names.join(", ")}`;
}

/** The lines of a student's fees a concession head falls on: the yearly instalments, or the fees of that name (server: accountCalc linesOfPart). */
export function linesOfHead<T extends { kind: string; name: string }>(lines: readonly T[], key: string): T[] {
  const nameKey = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();
  if (key.startsWith("yearly:")) return lines.filter((l) => l.kind === "yearly");
  return lines.filter((l) => l.kind !== "yearly" && l.kind !== "fine" && l.kind !== "bus" && l.kind !== "previous" && `fee:${nameKey(l.name)}` === key);
}

/**
 * What a concession does to a student's fees, fee by fee (2026-12-27, owner: a percent or rupees on the fees chosen, or on all of them), as the
 * server works it out (fees `discountShares` with parts): the yearly fees' parts are added and spread over the unpaid instalments; every other
 * fee on its own lines; never on what is paid. `on: "left"`: a percent of the yearly fee is of what is left of it.
 */
export function concessionPlan<T extends ConcessionLine>(
  lines: readonly T[],
  heads: readonly { key: string; name: string; amount: number; share: number | null }[],
  c: { mode: "percent" | "amount"; percent: number; on: DiscountOn; parts: readonly { key: string; value: number }[] }
) {
  const p = (n: number) => Math.round(n * 100);
  const r = (paise: number) => paise / 100;
  const room = new Map(lines.map((l) => [l.id, Math.max(0, p(l.amount) - p(l.paid) - p(l.off) - p(l.moved ?? 0))]));
  const got = new Map<string, number>();
  const free = (l: T) => room.get(l.id)! - (got.get(l.id) ?? 0);
  const spread = (base: readonly T[], asked: number) => {
    let rest = Math.min(asked, base.reduce((s, l) => s + Math.max(0, free(l)), 0));
    let active = base.filter((l) => free(l) > 0);
    while (rest > 0 && active.length > 0) {
      const parts = splitPaise(rest, active.map((l) => p(l.amount)));
      let given = 0;
      active.forEach((l, i) => {
        const part = Math.min(parts[i], free(l), rest - given);
        got.set(l.id, (got.get(l.id) ?? 0) + part);
        given += part;
      });
      if (given === 0) break;
      rest -= given;
      active = active.filter((l) => free(l) > 0);
    }
  };
  const sum = (of: readonly T[], pick: (l: T) => number) => of.reduce((s, l) => s + pick(l), 0);
  const percent = Number.isFinite(c.percent) && c.percent > 0 ? c.percent : 0;
  const pct = (paise: number) => Math.round((paise * percent) / 100 / 100) * 100;
  const yearly = lines.filter((l) => l.kind === "yearly");
  const yearlyRoom = sum(yearly, (l) => room.get(l.id)!);
  const yearlyWhole = c.on === "left" ? yearlyRoom : sum(yearly, (l) => p(l.amount));
  /** For each fee chosen: the concession asked on it, and whether that is more than is left to pay of it. */
  const asked = new Map<string, { asked: number; tooMuch: boolean }>();
  const chosen = new Set<string>();
  let onYearly = 0;
  for (const part of c.parts) {
    const head = heads.find((h) => h.key === part.key);
    const own = linesOfHead(lines, part.key);
    if (!head || own.length === 0) continue;
    own.forEach((l) => chosen.add(l.id));
    const value = Number.isFinite(part.value) && part.value > 0 ? part.value : 0;
    if (part.key.startsWith("yearly:")) {
      const share = head.share ?? 1;
      const want = c.mode === "percent" ? pct(yearlyWhole * share) : Math.min(p(value), Math.round(sum(yearly, (l) => p(l.amount)) * share));
      onYearly += want;
      asked.set(part.key, { asked: r(want), tooMuch: c.mode === "amount" && p(value) > p(head.amount) });
    } else {
      const want = c.mode === "percent" ? pct(sum(own, (l) => p(l.amount))) : Math.min(p(value), sum(own, (l) => p(l.amount)));
      const left = sum(own, (l) => room.get(l.id)!);
      asked.set(part.key, { asked: r(want), tooMuch: (c.mode === "amount" ? p(value) : want) > left });
      spread(own, want);
    }
  }
  spread(yearly, onYearly);
  const picked = lines.filter((l) => chosen.has(l.id));
  const whole = sum(picked, (l) => p(l.amount));
  const left = sum(picked, (l) => room.get(l.id)!);
  const off = [...got.values()].reduce((s, v) => s + v, 0);
  return {
    asked,
    /** The yearly fees chosen ask more than is left of the yearly fee. */
    yearlyTooMuch: onYearly > yearlyRoom,
    yearlyPaid: r(sum(yearly, (l) => p(l.amount)) - yearlyRoom),
    yearlyLeft: r(yearlyRoom),
    yearlyWhole: r(sum(yearly, (l) => p(l.amount))),
    whole: r(whole),
    paid: r(whole - left),
    left: r(left),
    off: r(off),
    after: r(left - off),
    rows: picked.filter((l) => room.get(l.id)! > 0).map((l) => ({ id: l.id, name: l.name, dueDate: l.dueDate, left: r(room.get(l.id)!), off: r(got.get(l.id) ?? 0), after: r(room.get(l.id)! - (got.get(l.id) ?? 0)) })),
  };
}

/** The most digits a rupee box takes before the point (2026-12-07, owner): up to ₹9,99,999. */
export const MAX_RUPEE_DIGITS = 6;
/** Whether what is typed in a rupee box is short enough: at most six digits before the point (paise after it are the box's own rule). */
export const fitsRupees = (text: string) => (text.split(".")[0].match(/\d/g)?.length ?? 0) <= MAX_RUPEE_DIGITS;

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th". */
export function ordinal(n: number): string {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen || last === 0 || last > 3 ? "th" : ["th", "st", "nd", "rd"][last]}`;
}

/** The server's word about each box, by path. */
export function fieldErrorsOf(err: unknown, get: (e: unknown) => { details?: unknown } | null): Record<string, string> {
  const details = get(err)?.details;
  const out: Record<string, string> = {};
  if (Array.isArray(details)) for (const d of details as { path?: string; message?: string }[]) if (d.path && d.message && !out[d.path]) out[d.path] = d.message;
  return out;
}

/** "1 class", "3 students". */
export const countWords = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const twoDigits = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim());

/** A whole number in words with crore, lakh and thousand: 12,50,000 -> "Twelve Lakh Fifty Thousand". */
function indianWords(n: number): string {
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));
  return parts.join(" ");
}

/** The amount as a receipt writes it: "Rupees One Hundred and Fifty Paise Only". */
export function rupeesInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  const whole = Math.floor(paise / 100);
  const left = paise % 100;
  return `Rupees ${whole ? indianWords(whole) : "Zero"}${left ? ` and ${twoDigits(left)} Paise` : ""} Only`;
}

/** Opens WhatsApp on a parent's number (an Indian mobile) with the message written: the school only presses Send. Nothing is sent by itself. */
export const whatsappLink = (mobile: string, message: string) => `https://wa.me/91${mobile}?text=${encodeURIComponent(message)}`;

/** A fee of a student's account, as much of it as the money rules below read. */
interface OwedLine {
  id: string;
  name: string;
  due: number;
  status: LineStatus;
}

/**
 * Where a payment goes, as the server puts it: the oldest fee still unpaid first (the account's lines come in that order). Each fee touched says
 * what it owed, what it gets and what it still owes after; worked in paise. What is less than the fee stays owed on it and is asked again with
 * the next one (2026-12-07, owner).
 */
export function whereMoneyGoes(lines: readonly OwedLine[], amount: number): { id: string; name: string; before: number; amount: number; after: number }[] {
  const p = (n: number) => Math.round(n * 100);
  let left = Number.isFinite(amount) ? p(amount) : 0;
  const out: { id: string; name: string; before: number; amount: number; after: number }[] = [];
  for (const line of lines) {
    if (left <= 0) break;
    const owed = p(line.due);
    const part = Math.min(left, owed);
    if (part <= 0) continue;
    out.push({ id: line.id, name: line.name, before: owed / 100, amount: part / 100, after: (owed - part) / 100 });
    left -= part;
  }
  return out;
}

/** What makes up "to pay now": every fee due today or gone by that is still owed, part paid or not at all. */
export const dueNowLines = <T extends OwedLine>(lines: readonly T[]): T[] => lines.filter((l) => l.due > 0 && (l.status === "due" || l.status === "late"));

/**
 * "To pay now" as lines to collect (2026-12-07, owner: instalment 3 not paid and 4 due = one line, "Instalments 3 + 4 of 4"): instalments one
 * after another in the account's order share a line, every other fee has its own. `upTo` is what pays everything up to and including the line,
 * since a payment fills the oldest fee first: the line's Collect fee starts with it.
 */
export function payNowRows<T extends OwedLine & { kind: string }>(lines: readonly T[]): { key: string; label: string; lines: T[]; amount: number; upTo: number }[] {
  const p = (n: number) => Math.round(n * 100);
  const groups: T[][] = [];
  for (const line of dueNowLines(lines)) {
    const last = groups.at(-1);
    if (last && line.kind === "yearly" && last[0].kind === "yearly") last.push(line);
    else groups.push([line]);
  }
  let upTo = 0;
  return groups.map((group) => {
    const amount = group.reduce((t, l) => t + p(l.due), 0);
    upTo += amount;
    const numbers = group.map((l) => /^Instalment (\d+) of (\d+)$/.exec(l.name));
    const label =
      group.length > 1 && numbers.every((m) => m && m[2] === numbers[0]![2]) ? `Instalments ${numbers.map((m) => m![1]).join(" + ")} of ${numbers[0]![2]}` : group.map((l) => l.name).join(" + ");
    return { key: group[0].id, label, lines: group, amount: amount / 100, upTo: upTo / 100 };
  });
}

/**
 * The next fee to pay after today (2026-12-07, owner: the student's page says when the next fee is due): the earliest day a fee still owed
 * falls on, and all that falls due that day. Null when nothing is owed later. In paise, so the sum is never a paisa out.
 */
export function nextFee(lines: readonly { dueDate: string; due: number; status: string }[]): { dueDate: string; amount: number } | null {
  const later = lines.filter((l) => l.due > 0 && l.status === "upcoming");
  if (later.length === 0) return null;
  const dueDate = later.reduce((first, l) => (l.dueDate < first ? l.dueDate : first), later[0].dueDate);
  const paise = later.filter((l) => l.dueDate === dueDate).reduce((sum, l) => sum + Math.round(l.due * 100), 0);
  return { dueDate, amount: paise / 100 };
}

/** The days a fee is late on the day it is paid: from its due date, never below 0 (a fee not due yet is not late). */
export function daysLate(dueDate: string, day: string): number {
  if (!dueDate || !day) return 0;
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/** The late fee the days make at an amount for each day, in paise so it is never a paisa out; 0 when no amount for a day is typed. */
export function lateFeeFor(days: number, perDay: number): number {
  if (!(days > 0) || !(perDay > 0)) return 0;
  return Math.round(days * Math.round(perDay * 100)) / 100;
}

/** The school's late-fine rule as an amount for each day (a month is 30 days, a year 365): where the Collect fee window starts; "" when there is no rule. */
export function perDayRate(rule: { per: "day" | "month" | "year"; amount: number } | null): string {
  if (!rule || !(rule.amount > 0)) return "";
  const each = rule.per === "day" ? rule.amount : rule.per === "month" ? rule.amount / 30 : rule.amount / 365;
  return String(Math.round(each * 100) / 100);
}
