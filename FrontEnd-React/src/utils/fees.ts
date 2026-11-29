import { FEE_NAMES, MORE_FEE_NAMES } from "../constants/fees";
import type { PlanType, StudentType } from "../types";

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
export function rupees(amount: number): string {
  const whole = Number.isInteger(amount);
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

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
export const amountFor = (fee: { amount: number; oldAmount: number }, who: StudentType) => (who === "old" ? fee.oldAmount : fee.amount);
/** The other kind of student. */
export const otherType = (who: StudentType): StudentType => (who === "new" ? "old" : "new");

const MONTHS_BETWEEN: Record<Exclude<PlanType, "custom">, number> = { monthly: 1, quarterly: 3, half_yearly: 6, once: 12 };

/** The due dates a way of paying starts with: the 10th of the first month of each period, never outside the session ("2026-04-10"). */
export function planDates(type: Exclude<PlanType, "custom">, startDate: string, endDate: string): string[] {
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
