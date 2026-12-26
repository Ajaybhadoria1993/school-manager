import type { PaymentKind, PlanPeriod, PriceSlab, SessionSubscription, Tier } from "../types";
import { formatDate } from "./helpers";

/** "Pro" (the per-student plan), "Basic" or "Basic + add-on": the plan a payment (or a school) is on. */
export const tierName = (p: { tier?: Tier | null; addon?: boolean; kind?: PaymentKind }) =>
  p.kind === "students" ? "New students" : p.kind === "addon" ? "Add-on only" : p.tier === "basic" ? (p.addon ? "Basic + add-on" : "Basic") : "Pro";

/** "5 students were added after your yearly plan was paid. Pay ₹590 for them by 09 Jan 2027." (and, once past, "... was due on ..."). */
export function extraMessage({ students, amount, payBy, overdue }: NonNullable<SessionSubscription["extra"]>): string {
  const who = `${students} ${students === 1 ? "student was" : "students were"} added after your yearly plan was paid.`;
  const money = `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
  const them = students === 1 ? "this student" : "them";
  return overdue ? `${who} The ${money} for ${them} was due on ${formatDate(payBy)}.` : `${who} Pay ${money} for ${them} by ${formatDate(payBy)}.`;
}

/** "Your free period ends on 04 Mar 2027 (6 days left)." and, once over, "... ended on ...". */
export function renewalMessage({ plan, validTill, daysLeft }: SessionSubscription): string {
  const what = plan === "free" ? "free period" : `${plan} subscription`;
  if (daysLeft < 0) return `Your ${what} ended on ${formatDate(validTill)}.`;
  const days = daysLeft === 0 ? "today is the last day" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
  return `Your ${what} ends on ${formatDate(validTill)} (${days}).`;
}

/** "2027-03-04" to "2027-03-05": the day a paid plan starts after the last free one. */
export const dayAfter = (day: string) => new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);

/** The plans to come, with the one just paid (or being paid) among them once. */
export const withPlan = (upcoming: PlanPeriod[], { cycle, from, to }: PlanPeriod): PlanPeriod[] => [...upcoming.filter((p) => p.from !== from), { cycle, from, to }];

/** One slab as typed: an empty box stays empty. */
export interface SlabRow {
  upTo: string;
  rate: string;
}

const asNumber = (value: string) => (value.trim() === "" ? null : Number(value));

export const rowsOf = (slabs: PriceSlab[]): SlabRow[] =>
  slabs.length > 0 ? slabs.map((s) => ({ upTo: s.upTo === null ? "" : String(s.upTo), rate: String(s.rate) })) : [{ upTo: "", rate: "" }];

/** The last row has no end, whatever its box held. */
export const slabsOf = (rows: SlabRow[]): PriceSlab[] => rows.map((row, i) => ({ upTo: i === rows.length - 1 ? null : asNumber(row.upTo), rate: Number(row.rate) }));

/** Where a slab begins: one after the slab before it ends; null while that end is empty. */
export function startOf(slabs: PriceSlab[], index: number): number | null {
  if (index === 0) return 1;
  const before = slabs[index - 1].upTo;
  return before === null ? null : before + 1;
}

/** "1 to 500 students", "501 students and above". */
export function slabName(slabs: PriceSlab[], index: number): string {
  const from = startOf(slabs, index);
  const to = slabs[index].upTo;
  if (to !== null) return `${from} to ${to} students`;
  return slabs.length === 1 ? "Any number of students" : `${from} students and above`;
}

/** What the server would refuse, in its words, so the question "save it?" is only asked for a price that can be saved. */
export function slabProblems(slabs: PriceSlab[]): string[] {
  const problems: string[] = [];
  let from = 1;
  slabs.forEach((slab, i) => {
    if (!(slab.rate > 0)) problems.push("Enter the price for a student");
    else if (slab.rate > 10_000) problems.push("That price is too high");
    if (i === slabs.length - 1) return;
    if (slab.upTo === null) problems.push("Say how many students this slab goes up to");
    else if (slab.upTo < from) problems.push(`Must be ${from} or more`);
    else from = slab.upTo + 1;
  });
  return [...new Set(problems)];
}
