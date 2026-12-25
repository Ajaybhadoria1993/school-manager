import { Types } from "mongoose";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { Student } from "../../students/models/Student";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { EXTRA_PAY_DAYS, type BillingCycle, type Tier } from "../constants";
import { SchoolSubscription } from "../models/SchoolSubscription";
import { SubscriptionPayment, type IExtraLine, type ISubscriptionPayment } from "../models/SubscriptionPayment";
import { addDays, monthsLeft } from "./days";
import { PricingService, type Pricing, type Quote } from "./pricing.service";

/** Active students of every side of the school (all its boards, mediums and branches): what it is charged for. */
export async function countActiveStudents(root: string | Types.ObjectId): Promise<number> {
  const sides = await recordsOfSchool(root.toString());
  const counts = await Promise.all(sides.map((side) => Student.countDocuments({ tenantId: side, status: "active" })));
  return counts.reduce((sum, n) => sum + n, 0);
}

/** New students on one yearly payment, with what that payment is, for the page and the receipt. */
export interface ExtraLine {
  payment: string;
  /** What the new students are added to: a Pro plan, Basic with the add-on, or the add-on bought for the rest of a Basic plan. */
  tier: Tier;
  addon: boolean;
  kind: "plan" | "addon";
  /** How many students that payment (with what was paid for since) covers. */
  paidFor: number;
  students: number;
  rate: number;
  months: number;
  from: string;
  to: string;
  base: number;
}

/** What the school owes for the students it added after paying for a year (docs/subscription.md > New students on a yearly plan). */
export interface ExtraStudentsDue {
  /** The most new students on any one of the lines (one line nearly always). */
  students: number;
  /** The first day there were more students than paid for, and the last day to pay for them; overdue after it (warnings only). */
  since: string;
  payBy: string;
  overdue: boolean;
  lines: ExtraLine[];
  quote: Quote;
}

type PaidRow = Pick<ISubscriptionPayment, "kind" | "tier" | "addon" | "cycle" | "students" | "rate" | "from" | "to" | "extraFor" | "orderedAt" | "paidAt"> & { _id: Types.ObjectId };

/** A student added after the last payment: who, and the day they were added. */
export interface NewStudent {
  id: string;
  name: string;
  admissionNumber: string;
  addedOn: Date;
}

/** Active students added after a day, over every side of the school: the latest 50, and how many in all. */
async function addedSince(root: string, since: Date): Promise<{ total: number; students: NewStudent[] }> {
  const sides = await recordsOfSchool(root);
  const perSide = await Promise.all(
    sides.map(async (side) => {
      const filter = { tenantId: side, status: "active" as const, createdAt: { $gt: since } };
      const [count, rows] = await Promise.all([
        Student.countDocuments(filter),
        Student.find(filter).sort({ createdAt: -1 }).limit(50).select("firstName lastName admissionNumber createdAt").lean(),
      ]);
      return { count, rows };
    })
  );
  const students = perSide
    .flatMap((s) => s.rows)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 50)
    .map((r) => ({ id: r._id.toString(), name: `${r.firstName} ${r.lastName}`.trim(), admissionNumber: r.admissionNumber, addedOn: r.createdAt }));
  return { total: perSide.reduce((sum, s) => sum + s.count, 0), students };
}

/**
 * A yearly payment that is charged for each student: Pro yearly, Basic yearly with the add-on, or the add-on for the rest of a Basic plan. A
 * monthly payment is not: the next month is charged for the students of that day. Basic without the add-on costs the same for any number.
 */
function perStudentYearly(p: PaidRow): boolean {
  const kind = p.kind ?? "plan";
  if (!p.from || !p.to || p.cycle !== "yearly") return false;
  if (kind === "addon") return true;
  return kind === "plan" && (p.tier !== "basic" || p.addon);
}

const paise = (value: number) => Math.round(value * 100) / 100;
const later = (a: string, b: string) => (b > a ? b : a);

export class ExtraStudents {
  /**
   * The new students on each yearly payment still running or to come: today's active students over what the payment and the "students"
   * payments made for it since cover. Each is charged at that payment's own rate for a student a month, for its months left (a part of a month
   * is a whole one), with no yearly discount. `except` leaves one payment out (to see what was owed before it). Students are counted only when
   * there is a yearly payment to add them to. The months are counted from `start`, the first day there were more students (today when not
   * kept yet), so paying late never costs less. A plan's first EXTRA_PAY_DAYS days are free of it (schools add students as a session
   * starts, and a plan bought in the free time starts later): the students are counted on the 15th day, from the plan's first day.
   */
  static async lines(root: string, today: string, count: () => Promise<number>, except?: Types.ObjectId, start: string = today): Promise<ExtraLine[]> {
    const paid = await SubscriptionPayment.find({ tenantId: root, status: "paid", to: { $gte: today }, ...(except ? { _id: { $ne: except } } : {}) })
      .select("kind tier addon cycle students rate from to extraFor orderedAt paidAt")
      .lean<PaidRow[]>();
    const yearly = paid.filter((p) => perStudentYearly(p) && today >= ExtraStudents.graceEnd(p.from!));
    if (yearly.length === 0) return [];
    const students = await count();
    const extraPaid = paid.filter((p) => p.kind === "students").flatMap((p) => p.extraFor ?? []);
    return yearly.flatMap((p): ExtraLine[] => {
      const paidFor = p.students + extraPaid.filter((line) => line.payment.equals(p._id)).reduce((sum, line) => sum + line.students, 0);
      const extra = students - paidFor;
      if (extra <= 0 || !p.rate) return [];
      const from = start <= ExtraStudents.graceEnd(p.from!) ? p.from! : later(start, p.from!);
      const months = monthsLeft(from, p.to!);
      const kind = p.kind === "addon" ? "addon" : "plan";
      return [{ payment: p._id.toString(), tier: p.tier === "basic" ? "basic" : "pro", addon: p.tier === "basic", kind, paidFor, students: extra, rate: p.rate, months, from, to: p.to!, base: paise(extra * p.rate * months) }];
    });
  }

  /**
   * What the school owes now for its new students, or null when nothing. `write` keeps the day it began (`extraSince`), so the 15 days run from
   * the first day there were more students; without it (the session) the kept day is only read, and a day not kept yet is today.
   */
  static async due(root: string, pricing: Pricing, count: () => Promise<number>, options: { write: boolean; today?: string }): Promise<ExtraStudentsDue | null> {
    const today = options.today ?? indiaNow().date;
    const stored = (await SchoolSubscription.findOne({ tenantId: root }).select("extraSince").lean())?.extraSince ?? null;
    const lines = await ExtraStudents.lines(root, today, count, undefined, stored ?? today);
    if (options.write) await ExtraStudents.keepSince(root, lines.length > 0, stored, today);
    if (lines.length === 0) return null;
    const since = stored ?? today;
    const payBy = addDays(since, EXTRA_PAY_DAYS);
    const base = paise(lines.reduce((sum, line) => sum + line.base, 0));
    return { students: Math.max(...lines.map((line) => line.students)), since, payBy, overdue: today > payBy, lines, quote: { rate: lines[0].rate, ...PricingService.withGst(pricing, base) } };
  }

  /** The day a yearly plan's new students are first counted: EXTRA_PAY_DAYS after its first day (16 Mar: 31 Mar). */
  static graceEnd(planFrom: string): string {
    return addDays(planFrom, EXTRA_PAY_DAYS);
  }

  /**
   * The students added since the last payment that counted them, for the Subscription page's "New students" card: which, and on what day.
   * A Pro monthly plan: they go into the next monthly payment (its day, students and price). A yearly plan charged per student: since it (or the
   * last payment for its new students) was paid. Null when there is no such plan or nobody new.
   */
  static async newSince(root: string, pricing: Pricing, students: number, today: string) {
    const paid = await SubscriptionPayment.find({ tenantId: root, status: "paid", to: { $gte: today } })
      .select("kind tier addon cycle students rate from to extraFor orderedAt paidAt")
      .lean<PaidRow[]>();
    const plans = paid.filter((p) => (p.kind ?? "plan") === "plan" && p.from && p.to).sort((a, b) => a.from!.localeCompare(b.from!));
    const running = plans.find((p) => p.from! <= today) ?? plans[0];
    if (!running) return null;
    let cycle: BillingCycle;
    let since: Date;
    let next: { on: string; students: number; quote: Quote } | null = null;
    // A yearly plan in its first 15 days (or not started): the day its new students are counted and billed.
    let billOn: string | null = null;
    if (running.cycle === "monthly") {
      if (running.tier === "basic") return null;
      // The last monthly payment counted the students of the day it was ordered; the next one starts the day after it.
      const last = plans.filter((p) => p.cycle === "monthly").at(-1)!;
      cycle = "monthly";
      since = last.orderedAt;
      const quote = PricingService.quote(pricing, students, { tier: "pro", addon: false, cycle: "monthly" });
      if (quote) next = { on: addDays(last.to!, 1), students, quote };
    } else {
      if (!perStudentYearly(running)) return null;
      cycle = "yearly";
      const forIt = paid.filter((p) => p.kind === "students" && p.extraFor?.some((l) => l.payment.equals(running._id)) && p.paidAt).map((p) => p.paidAt!);
      since = [running.orderedAt, ...forIt].reduce((a, b) => (b > a ? b : a));
      const counted = ExtraStudents.graceEnd(running.from!);
      if (today < counted) billOn = counted;
    }
    const added = await addedSince(root, since);
    if (added.total === 0) return null;
    return { cycle, since, ...added, next, billOn };
  }

  /** The lines as they are kept on a "students" payment. */
  static toStored(lines: ExtraLine[]): IExtraLine[] {
    return lines.map((line) => ({ payment: new Types.ObjectId(line.payment), students: line.students, rate: line.rate, months: line.months, from: line.from, to: line.to }));
  }

  /** Sets the first day of owing when it begins, and clears it once nothing is owed. Writes only when it changes. */
  private static async keepSince(root: string, owes: boolean, stored: string | null, today: string): Promise<void> {
    if (owes && !stored) await SchoolSubscription.updateOne({ tenantId: root, $or: [{ extraSince: null }, { extraSince: { $exists: false } }] }, { $set: { extraSince: today } });
    if (!owes && stored) await SchoolSubscription.updateOne({ tenantId: root }, { $set: { extraSince: null } });
  }

  /**
   * After a "students" payment: what is still owed (students added while paying) gets its own 15 days from today; nothing owed clears the day.
   * A payment for students nobody owed (two orders paid at once) is told to the owner, as a second Basic payment is.
   */
  static async afterPayment(root: string, payment: Pick<ISubscriptionPayment, "number"> & { _id: Types.ObjectId }): Promise<void> {
    const today = indiaNow().date;
    const count = () => countActiveStudents(root);
    const before = await ExtraStudents.lines(root, today, count, payment._id);
    if (before.length === 0) {
      reportError(new Error(`A payment for new students was taken (${payment.number}) when none were owed.`), { source: "subscriptionDuplicate", tenantId: root });
    }
    const still = (await ExtraStudents.lines(root, today, count)).length > 0;
    await SchoolSubscription.updateOne({ tenantId: root }, { $set: { extraSince: still ? today : null } });
  }

  /** The half-hourly look: keeps `extraSince` right for a school whose students changed without anyone opening the Subscription page. */
  static async refresh(root: string | Types.ObjectId, pricing: Pricing): Promise<void> {
    const id = root.toString();
    await ExtraStudents.due(id, pricing, () => countActiveStudents(id), { write: true });
  }
}

