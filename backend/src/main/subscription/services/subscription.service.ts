import { Types } from "mongoose";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { Student } from "../../students/models/Student";
import { Tenant } from "../../tenants/models/Tenant";
import { recordsOfSchool } from "../../tenants/services/schoolSides";
import { ORDER_MINUTES, WARN_DAYS, type BillingCycle } from "../constants";
import { SchoolSubscription } from "../models/SchoolSubscription";
import { SubscriptionPayment, type ISubscriptionPayment } from "../models/SubscriptionPayment";
import { addDays, addMonths, daysBetween } from "./days";
import { PricingService, type Pricing } from "./pricing.service";

export type SubscriptionState = "free" | "paid" | "due";

interface Cover {
  freeTill: string;
  paidTill: string | null;
  paidCycle: BillingCycle | null;
}

export interface Standing {
  freeTill: string;
  paidTill: string | null;
  state: SubscriptionState;
  /** What covers the school up to validTill: the free time, or the last payment. */
  plan: "free" | BillingCycle;
  /** The last day covered, free or paid. */
  validTill: string;
  /** Days from today to validTill; below zero once it is over. */
  daysLeft: number;
}

/** What the administrator's session says about the cover: for the dashboard, the window at sign-in and the bar across the top. */
export interface SessionSubscription {
  state: SubscriptionState;
  plan: Standing["plan"];
  validTill: string;
  daysLeft: number;
  /** In the last days, or over: say so. Never before a price is set. */
  warn: boolean;
  /** A plan of the other kind is paid for behind the running one: which runs now, which comes, and from what day. */
  change?: { running: BillingCycle; next: BillingCycle; on: string };
}

export interface PlanPeriod {
  cycle: BillingCycle;
  from: string;
  to: string;
}

/**
 * From the payments not over yet: the plan of today, and those that start later (first one first). A newer payment never takes over a running
 * one: it starts the day after what is covered.
 */
function periodsOf(payments: { cycle: BillingCycle; from: string | null; to: string | null }[], today: string) {
  const periods = payments
    .flatMap((p): PlanPeriod[] => (p.from && p.to && p.to >= today ? [{ cycle: p.cycle, from: p.from, to: p.to }] : []))
    .sort((a, b) => a.from.localeCompare(b.from));
  return { running: periods.find((p) => p.from <= today) ?? null, upcoming: periods.filter((p) => p.from > today) };
}

const indiaDay = (date: Date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const later = (a: string, b: string | null) => (b && b > a ? b : a);

function standingOf(cover: Cover, today: string): Standing {
  const validTill = later(cover.freeTill, cover.paidTill);
  const state: SubscriptionState = today <= cover.freeTill ? "free" : cover.paidTill && today <= cover.paidTill ? "paid" : "due";
  const plan = cover.paidTill && cover.paidTill > cover.freeTill ? (cover.paidCycle ?? "monthly") : "free";
  return { freeTill: cover.freeTill, paidTill: cover.paidTill, state, plan, validTill, daysLeft: daysBetween(today, validTill) };
}

/** The days the next payment covers: from the day after what is covered now, or from today once that is over. */
function nextPeriod(cover: Cover, cycle: BillingCycle, today: string): { from: string; to: string } {
  const from = later(today, addDays(later(cover.freeTill, cover.paidTill), 1));
  return { from, to: addDays(addMonths(from, cycle === "yearly" ? 12 : 1), -1) };
}

const toPaymentDto = (p: ISubscriptionPayment & { _id: Types.ObjectId }) => ({
  id: p._id.toString(),
  number: p.number,
  cycle: p.cycle,
  students: p.students,
  rate: p.rate,
  amount: p.amount,
  discountPercent: p.discountPercent,
  status: p.status,
  gateway: p.gateway,
  from: p.from,
  to: p.to,
  paidOn: p.paidAt ? indiaDay(p.paidAt) : null,
});

/** A school's subscription (docs/subscription.md). Every method takes the school's OWN record: one bill for all its mediums and branches. */
export class SubscriptionService {
  /** The school's own record, whichever side of it the request is on. */
  static async rootOf(tenantId: string): Promise<string> {
    const record = await Tenant.findById(tenantId).select("parentTenantId").lean();
    return record?.parentTenantId ? record.parentTenantId.toString() : tenantId;
  }

  /** Active students of every side of the school: what it is charged for. */
  static async countStudents(tenantId: string): Promise<number> {
    const sides = await recordsOfSchool(tenantId);
    const counts = await Promise.all(sides.map((side) => Student.countDocuments({ tenantId: side, status: "active" })));
    return counts.reduce((sum, n) => sum + n, 0);
  }

  /** The day a school's free time started: the day it was approved. */
  private static async freeFromOf(tenantId: string): Promise<string> {
    const school = (await Tenant.findById(tenantId).select("review createdAt").lean()) as { review?: { approvedAt?: Date | null }; createdAt?: Date } | null;
    const since = school?.review?.approvedAt ?? school?.createdAt;
    return since ? indiaDay(since) : indiaNow().date;
  }

  /** The last free day of a school given this many months, counted from the day it was approved. */
  private static async freeTillOf(tenantId: string, freeMonths: number): Promise<string> {
    return addDays(addMonths(await SubscriptionService.freeFromOf(tenantId), freeMonths), -1);
  }

  /** The cover a school has: what is stored, or what its approval gives it (nothing is written here). */
  private static async coverOf(tenantId: string, pricing: Pricing): Promise<Cover> {
    const stored = await SchoolSubscription.findOne({ tenantId }).lean();
    if (stored) return { freeTill: stored.freeTill, paidTill: stored.paidTill, paidCycle: stored.paidCycle ?? null };
    return { freeTill: await SubscriptionService.freeTillOf(tenantId, pricing.freeMonths), paidTill: null, paidCycle: null };
  }

  /** The same, kept: from here a change of the free months does not touch this school. */
  private static async ensure(tenantId: string, pricing?: Pricing): Promise<Cover> {
    const cover = await SubscriptionService.coverOf(tenantId, pricing ?? (await PricingService.get()));
    await SchoolSubscription.updateOne({ tenantId }, { $setOnInsert: cover }, { upsert: true });
    return cover;
  }

  /** At approval: the free months start, as many as the super admin gives this school (the usual number when none is said). */
  static async start(tenantId: string, freeMonths?: number): Promise<void> {
    const root = await SubscriptionService.rootOf(tenantId);
    if (freeMonths === undefined) {
      await SubscriptionService.ensure(root);
      return;
    }
    await SchoolSubscription.updateOne({ tenantId: root }, { $set: { freeTill: await SubscriptionService.freeTillOf(root, freeMonths) } }, { upsert: true });
  }

  static async overview(tenantId: string) {
    const root = await SubscriptionService.rootOf(tenantId);
    const pricing = await PricingService.get();
    const [cover, freeFrom, students, payments] = await Promise.all([
      SubscriptionService.ensure(root, pricing),
      SubscriptionService.freeFromOf(root),
      SubscriptionService.countStudents(root),
      SubscriptionPayment.find({ tenantId: root, status: "paid" }).sort({ paidAt: -1, _id: -1 }).limit(60).lean(),
    ]);
    const price = PricingService.priceFor(pricing, students);
    const today = indiaNow().date;
    return {
      students,
      priceSet: price !== null,
      rate: price?.rate ?? null,
      monthly: price?.monthly ?? null,
      yearly: price?.yearly ?? null,
      yearlyDiscountPercent: pricing.yearlyDiscountPercent,
      freeFrom,
      ...standingOf(cover, today),
      ...periodsOf(payments, today),
      next: { monthly: nextPeriod(cover, "monthly", today), yearly: nextPeriod(cover, "yearly", today) },
      /** Payments are the test step until Razorpay is added; false where that step is switched off (a live server). */
      canPay: env.paymentTestMode,
      testMode: env.paymentTestMode,
      payments: payments.map(toPaymentDto),
    };
  }

  /** For the administrator's session. Nothing is written here. */
  static async forSession(tenantId: string): Promise<SessionSubscription> {
    const pricing = await PricingService.get();
    const today = indiaNow().date;
    const { state, plan, validTill, daysLeft } = standingOf(await SubscriptionService.coverOf(tenantId, pricing), today);
    const session: SessionSubscription = { state, plan, validTill, daysLeft, warn: pricing.slabs.length > 0 && daysLeft <= WARN_DAYS[plan] };
    if (state !== "paid") return session;
    const { running, upcoming } = periodsOf(await SubscriptionPayment.find({ tenantId, status: "paid", to: { $gte: today } }).select("cycle from to").lean(), today);
    const next = running && upcoming.find((p) => p.cycle !== running.cycle);
    return running && next ? { ...session, change: { running: running.cycle, next: next.cycle, on: next.from } } : session;
  }

  /** Step 1 of paying: the amount is worked out here, never taken from the browser. A new order replaces an unpaid one. */
  static async order(tenantId: string, cycle: BillingCycle, userId: string) {
    if (!env.paymentTestMode) throw new ApiError(503, "Online payment is not set up yet.", undefined, "PAYMENTS_NOT_READY");
    const root = await SubscriptionService.rootOf(tenantId);
    const pricing = await PricingService.get();
    const cover = await SubscriptionService.ensure(root, pricing);
    const students = await SubscriptionService.countStudents(root);
    const price = PricingService.priceFor(pricing, students);
    if (!price) throw ApiError.conflict("The price is not set yet. Please contact the platform administrator.", "PRICE_NOT_SET");
    if (students === 0) throw ApiError.conflict("There are no active students to pay for.", "NO_STUDENTS");

    await SubscriptionPayment.deleteMany({ tenantId: root, status: "created" });
    const id = new Types.ObjectId();
    const now = indiaNow();
    const payment = await SubscriptionPayment.create({
      _id: id,
      tenantId: root,
      number: `SUB-${now.date.replace(/-/g, "")}-${id.toString().slice(-6).toUpperCase()}`,
      cycle,
      students,
      rate: price.rate,
      amount: PricingService.amountFor(price, cycle),
      discountPercent: cycle === "yearly" ? pricing.yearlyDiscountPercent : 0,
      gateway: "test",
      orderedBy: new Types.ObjectId(userId),
      orderedAt: now.at,
    });
    return { ...toPaymentDto(payment.toObject()), ...nextPeriod(cover, cycle, now.date) };
  }

  /**
   * Step 2: the money has come, so the school is covered for the days after what it had. Today this is the test step (no money moves); with
   * Razorpay, its signature is checked here before anything is written.
   */
  static async confirm(tenantId: string, orderId: string) {
    if (!env.paymentTestMode) throw new ApiError(503, "Online payment is not set up yet.", undefined, "PAYMENTS_NOT_READY");
    const root = await SubscriptionService.rootOf(tenantId);
    const paidAlready = () => ApiError.conflict("This payment is already done.", "ALREADY_PAID");
    const order = await SubscriptionPayment.findOne({ _id: orderId, tenantId: root }).lean();
    if (!order) throw ApiError.notFound("That payment order was not found.");
    if (order.status === "paid") throw paidAlready();
    const now = indiaNow();
    if (now.at.getTime() - order.orderedAt.getTime() > ORDER_MINUTES * 60_000) {
      throw ApiError.conflict("This payment took too long. Start it again.", "ORDER_EXPIRED");
    }
    // Claimed in one step: of two clicks at once, one pays.
    const claimed = await SubscriptionPayment.findOneAndUpdate({ _id: order._id, tenantId: root, status: "created" }, { $set: { status: "paid", paidAt: now.at } });
    if (!claimed) throw paidAlready();

    for (let attempt = 0; attempt < 5; attempt++) {
      const cover = await SubscriptionService.ensure(root);
      const period = nextPeriod(cover, order.cycle, now.date);
      // Only on top of the cover just read, so two payments never cover the same days.
      const moved = await SchoolSubscription.updateOne({ tenantId: root, paidTill: cover.paidTill }, { $set: { paidTill: period.to, paidCycle: order.cycle } });
      if (moved.matchedCount === 0) continue;
      const paid = await SubscriptionPayment.findOneAndUpdate({ _id: order._id, tenantId: root }, { $set: period }, { new: true }).lean();
      return toPaymentDto(paid!);
    }
    await SubscriptionPayment.updateOne({ _id: order._id, tenantId: root }, { $set: { status: "created", paidAt: null } });
    throw ApiError.conflict("Another payment is going through. Try again.", "PAYMENT_BUSY");
  }

  // ---- the platform's side

  private static schoolFilter = { approvalStatus: "approved", parentTenantId: null } as const;

  static async schools() {
    const pricing = await PricingService.get();
    const today = indiaNow().date;
    const schools = await Tenant.find(SubscriptionService.schoolFilter).select("name").sort({ name: 1 }).lean();
    const items = await Promise.all(
      schools.map(async (school) => {
        const id = school._id.toString();
        const [cover, students] = await Promise.all([SubscriptionService.ensure(id, pricing), SubscriptionService.countStudents(id)]);
        const price = PricingService.priceFor(pricing, students);
        const { state, freeTill, paidTill, validTill } = standingOf(cover, today);
        return { id, name: school.name, students, rate: price?.rate ?? null, monthly: price?.monthly ?? null, state, freeTill, paidTill, validTill };
      })
    );
    return { items };
  }

  static async setFreeTill(schoolId: string, freeTill: string): Promise<void> {
    if (!(await Tenant.exists({ _id: schoolId, ...SubscriptionService.schoolFilter }))) throw ApiError.notFound("School not found");
    await SubscriptionService.ensure(schoolId);
    await SchoolSubscription.updateOne({ tenantId: schoolId }, { $set: { freeTill } });
  }
}
