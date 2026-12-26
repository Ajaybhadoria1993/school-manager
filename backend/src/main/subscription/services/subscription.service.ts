import { Types } from "mongoose";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { reportError } from "../../../utils/logger";
import { Tenant } from "../../tenants/models/Tenant";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { ORDER_MINUTES, UNPAID_GATEWAY_ORDER_HOURS, WARN_DAYS, type BillingCycle, type Tier } from "../constants";
import { SchoolSubscription } from "../models/SchoolSubscription";
import { SubscriptionPayment, type IExtraLine, type ISubscriptionPayment, type PaymentKind } from "../models/SubscriptionPayment";
import { addDays, addMonths, daysBetween, monthsLeft } from "./days";
import { countActiveStudents, ExtraStudents } from "./extraStudents.service";
import { PlanFeatures } from "./planFeatures.service";
import { PricingService, type Pricing, type Quote } from "./pricing.service";
import { isRazorpayOn, RazorpayService } from "./razorpay.service";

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
  /** Students added after a yearly plan was paid: how many, what they cost (with GST), the last day to pay, and whether that is past. */
  extra?: { students: number; amount: number; payBy: string; overdue: boolean };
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

/** The few fields of a paid payment that a school's plan and the totals are worked out from. */
type StandingPayment = Pick<ISubscriptionPayment, "kind" | "tier" | "addon" | "cycle" | "from" | "to" | "paidAt" | "amount" | "gst" | "gateway"> & { tenantId: Types.ObjectId };

const toPaymentDto = (p: ISubscriptionPayment & { _id: Types.ObjectId }) => ({
  id: p._id.toString(),
  number: p.number,
  cycle: p.cycle,
  // An older payment has no tier, or the first name of Pro ("standard").
  tier: p.tier === "basic" ? "basic" : "pro",
  addon: p.addon ?? false,
  kind: p.kind ?? "plan",
  students: p.students,
  rate: p.rate,
  /** What was charged. `base` and `gst` are the price and the GST in it (an older payment had no GST). */
  amount: p.amount,
  base: p.base ?? p.amount,
  gst: p.gst ?? 0,
  gstPercent: p.gstPercent ?? 0,
  discountPercent: p.discountPercent,
  status: p.status,
  gateway: p.gateway,
  from: p.from,
  to: p.to,
  paidOn: p.paidAt ? indiaDay(p.paidAt) : null,
  // A payment for new students: on which yearly payment, how many, at what rate, for how many months.
  ...(p.extraFor?.length ? { extraFor: p.extraFor.map((line) => ({ students: line.students, rate: line.rate, months: line.months, from: line.from, to: line.to })) } : {}),
});

/** The prices a school can pick from, with the GST on each, for the Subscription page's cards. Null where a plan is not offered. */
function plansOf(pricing: Pricing, students: number) {
  const quote = (tier: Tier, addon: boolean, cycle: BillingCycle): Quote | null => PricingService.quote(pricing, students, { tier, addon, cycle });
  return {
    gstPercent: pricing.gstPercent,
    pro: { monthly: quote("pro", false, "monthly"), yearly: quote("pro", false, "yearly") },
    basic: pricing.basicYearly === null ? null : { yearly: quote("basic", false, "yearly"), yearlyWithAddon: quote("basic", true, "yearly"), addonRate: pricing.addonRate },
  };
}

/** A school's subscription (docs/subscription.md). Every method takes the school's OWN record: one bill for all its mediums and branches. */
export class SubscriptionService {
  /** The school's own record, whichever side of it the request is on. */
  static async rootOf(tenantId: string): Promise<string> {
    const record = await Tenant.findById(tenantId).select("parentTenantId").lean();
    return record?.parentTenantId ? record.parentTenantId.toString() : tenantId;
  }

  /** Active students of every side of the school: what it is charged for. */
  static async countStudents(tenantId: string): Promise<number> {
    return countActiveStudents(tenantId);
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
    const plans = payments.filter((p) => (p.kind ?? "plan") === "plan");
    return {
      students,
      priceSet: price !== null,
      rate: price?.rate ?? null,
      monthly: price?.monthly ?? null,
      yearly: price?.yearly ?? null,
      yearlyDiscountPercent: pricing.yearlyDiscountPercent,
      freeFrom,
      ...standingOf(cover, today),
      ...periodsOf(plans, today),
      next: { monthly: nextPeriod(cover, "monthly", today), yearly: nextPeriod(cover, "yearly", today) },
      plans: plansOf(pricing, students),
      addonNow: await SubscriptionService.addonNow(root, pricing, students, today),
      /** Students added after a yearly plan was paid, to be paid for within 15 days (docs/subscription.md). Null when there are none. */
      extraStudents: await ExtraStudents.due(root, pricing, async () => students, { write: true, today }),
      /** Who was added since the last payment and when: for a monthly plan, what the next payment will be. Null when nobody. */
      newStudents: await ExtraStudents.newSince(root, pricing, students, today),
      /** The Basic plan already paid for (running, or paid and starting later): it is not sold again, only the add-on can be added to it. */
      basicPaid: await SubscriptionService.runningBasic(root, today),
      /** Through Razorpay when its keys are set; else the test step (no money), which a live server has switched off. */
      canPay: isRazorpayOn() || env.paymentTestMode,
      testMode: !isRazorpayOn() && env.paymentTestMode,
      payments: payments.map(toPaymentDto),
    };
  }

  /**
   * The add-on for the rest of a Basic plan that is running now: until when, how many months are left (a part of a month counts as a month) and
   * what it costs for today's students. Null when there is nothing to add: no Basic plan running, the add-on already taken, or not offered.
   */
  private static async addonNow(root: string, pricing: Pricing, students: number, today: string) {
    const running = await SubscriptionService.runningBasic(root, today);
    if (!running || running.addonTaken || students === 0) return null;
    const days = SubscriptionService.addonDays(running, "yearly", today);
    if (!days) return null;
    const months = monthsLeft(days.from, days.to);
    const quote = PricingService.addonQuote(pricing, students, months);
    // One month more, when more than a month is left (else the rest of the plan is the one month).
    const monthDays = SubscriptionService.addonDays(running, "monthly", today);
    const monthQuote = monthDays && months > 1 ? PricingService.addonQuote(pricing, students, 1) : null;
    return (
      quote && {
        from: days.from,
        startsLater: days.from > today,
        until: running.to,
        months,
        rate: pricing.addonRate!,
        quote,
        /** The add-on is on already, till this day (paid month by month). */
        onTill: running.addonTill,
        monthly: monthDays && monthQuote ? { from: monthDays.from, to: monthDays.to, quote: monthQuote } : null,
      }
    );
  }

  /**
   * The Basic plan the school has paid for that is running now, or else the next one to start (a school still in its free time has paid for a
   * plan that begins later), and whether the add-on (in it, or bought for it) is already on.
   */
  private static async runningBasic(root: string, today: string, except?: Types.ObjectId) {
    const paid = await SubscriptionPayment.find({ tenantId: root, status: "paid", to: { $gte: today }, ...(except ? { _id: { $ne: except } } : {}) }).select("tier addon kind from to").sort({ from: 1 }).lean();
    const plan = paid.find((p) => (p.kind ?? "plan") === "plan" && p.tier === "basic" && p.from && p.to);
    if (!plan || !plan.from || !plan.to) return null;
    // The add-on can be paid month by month: it is on till the last day any add-on payment covers, and all of it once that reaches the plan's end.
    const addonEnds = paid.filter((p) => p.kind === "addon" && !!p.to && p.to >= plan.from! && !!p.from && p.from <= plan.to!).map((p) => p.to!);
    const addonTill = plan.addon ? plan.to : addonEnds.length > 0 ? addonEnds.reduce((a, b) => (a > b ? a : b)) : null;
    return { from: plan.from, to: plan.to, addonTill, addonTaken: addonTill !== null && addonTill >= plan.to };
  }

  /**
   * The days an add-on payment would cover on a Basic plan: it begins on the first day not covered yet (today, the plan's first day, or the day
   * after what is paid already) and goes on for one month ("monthly") or to the plan's last day ("yearly", the rest of the plan). Null when nothing is left.
   */
  private static addonDays(plan: { from: string; to: string; addonTill: string | null }, cycle: BillingCycle, today: string): { from: string; to: string } | null {
    const first = later(later(today, plan.from), plan.addonTill ? addDays(plan.addonTill, 1) : today);
    if (first > plan.to) return null;
    const end = cycle === "monthly" ? addDays(addMonths(first, 1), -1) : plan.to;
    return { from: first, to: end < plan.to ? end : plan.to };
  }

  /** For the administrator's session. Nothing is written here. */
  static async forSession(tenantId: string): Promise<SessionSubscription> {
    const pricing = await PricingService.get();
    const today = indiaNow().date;
    const { state, plan, validTill, daysLeft } = standingOf(await SubscriptionService.coverOf(tenantId, pricing), today);
    const session: SessionSubscription = { state, plan, validTill, daysLeft, warn: pricing.slabs.length > 0 && daysLeft <= WARN_DAYS[plan] };
    // New students on a yearly plan (one paid during the free time too, for when it starts). Students are counted only when there is one.
    const root = await SubscriptionService.rootOf(tenantId);
    const extra = await ExtraStudents.due(root, pricing, () => countActiveStudents(root), { write: false, today });
    if (extra) session.extra = { students: extra.students, amount: extra.quote.total, payBy: extra.payBy, overdue: extra.overdue };
    if (state !== "paid") return session;
    const { running, upcoming } = periodsOf(await SubscriptionPayment.find({ tenantId, status: "paid", kind: { $nin: ["addon", "students"] }, to: { $gte: today } }).select("cycle from to").lean(), today);
    const next = running && upcoming.find((p) => p.cycle !== running.cycle);
    return running && next ? { ...session, change: { running: running.cycle, next: next.cycle, on: next.from } } : session;
  }

  /** Step 1 of paying: the amount is worked out here, never taken from the browser. A new order replaces an unpaid one. */
  static async order(tenantId: string, input: { cycle: BillingCycle; tier?: Tier; addon?: boolean; addonOnly?: boolean; extraStudents?: boolean }, userId: string) {
    const gateway = isRazorpayOn() ? "razorpay" : env.paymentTestMode ? "test" : null;
    if (!gateway) throw new ApiError(503, "Online payment is not set up yet.", undefined, "PAYMENTS_NOT_READY");
    const root = await SubscriptionService.rootOf(tenantId);
    const pricing = await PricingService.get();
    if (input.extraStudents === true) return SubscriptionService.orderExtraStudents(root, pricing, gateway, userId);
    const addonOnly = input.addonOnly === true;
    const tier = addonOnly ? "basic" : (input.tier ?? "pro");
    // The add-on belongs to Basic: Pro already has every feature.
    const addon = addonOnly || (tier === "basic" && input.addon === true);
    const { cycle } = input;
    if (tier === "basic" && !addonOnly) {
      const have = await SubscriptionService.runningBasic(root, indiaNow().date);
      if (have) throw ApiError.conflict(`You have already paid for the Basic plan (till ${have.to}). It cannot be paid again while it lasts. You can add the 4 features to it.`, "BASIC_ALREADY_PAID");
    }
    const cover = await SubscriptionService.ensure(root, pricing);
    const students = await SubscriptionService.countStudents(root);
    if (tier === "basic") {
      if (pricing.basicYearly === null) throw ApiError.conflict(`The Basic plan is not offered yet. Please contact ${env.supportEmail}.`, "PLAN_NOT_OFFERED");
      if (cycle !== "yearly" && !addonOnly) throw ApiError.badRequest("The Basic plan is paid for a year.", "BASIC_IS_YEARLY");
      if (addon && pricing.addonRate === null) throw ApiError.conflict(`The all-features add-on is not offered yet. Please contact ${env.supportEmail}.`, "PLAN_NOT_OFFERED");
    }
    // The add-on alone is for the days of the Basic plan: one month at a time ("monthly") or all the rest of it ("yearly"). No new days, a price for the months.
    let addonDays: { from: string; to: string } | null = null;
    if (addonOnly) {
      const running = await SubscriptionService.runningBasic(root, indiaNow().date);
      if (!running) throw ApiError.conflict("The add-on can be added to a Basic plan you have paid for. Choose Basic with the add-on when you pay for the plan.", "NO_BASIC_PLAN");
      if (running.addonTaken) throw ApiError.conflict("You already have all the features till the end of your plan.", "ADDON_ALREADY_ON");
      if (pricing.addonRate === null) throw ApiError.conflict(`The all-features add-on is not offered yet. Please contact ${env.supportEmail}.`, "PLAN_NOT_OFFERED");
      addonDays = SubscriptionService.addonDays(running, cycle, indiaNow().date);
      if (!addonDays) throw ApiError.conflict("You already have all the features till the end of your plan.", "ADDON_ALREADY_ON");
    }
    const quote = addonDays ? PricingService.addonQuote(pricing, students, monthsLeft(addonDays.from, addonDays.to)) : PricingService.quote(pricing, students, { tier, addon, cycle });
    if (!quote) throw ApiError.conflict(`The price is not set yet. Please contact ${env.supportEmail}.`, "PRICE_NOT_SET");
    // Basic by itself costs the same for any number of students; Pro and the add-on are charged for each student.
    if (students === 0 && (tier === "pro" || addon)) throw ApiError.conflict("There are no active students to pay for.", "NO_STUDENTS");
    return SubscriptionService.place(root, pricing, gateway, userId, {
      kind: addonDays ? "addon" : "plan",
      tier,
      addon,
      cycle,
      students,
      quote,
      discountPercent: tier === "pro" && cycle === "yearly" ? pricing.yearlyDiscountPercent : 0,
      // The days of an add-on are known now; those of a plan are set when it is paid.
      days: addonDays,
      shownDays: addonDays ?? nextPeriod(cover, cycle, indiaNow().date),
    });
  }

  /**
   * The students added after a yearly plan was paid, for its months left (docs/subscription.md > New students on a yearly plan). The amount and
   * the lines are worked out here from today's students, as for any order.
   */
  private static async orderExtraStudents(root: string, pricing: Pricing, gateway: "razorpay" | "test", userId: string) {
    await SubscriptionService.ensure(root, pricing);
    const due = await ExtraStudents.due(root, pricing, () => SubscriptionService.countStudents(root), { write: true });
    if (!due) throw ApiError.conflict("There are no new students to pay for.", "NO_EXTRA_STUDENTS");
    const [first] = due.lines;
    const days = { from: due.lines.reduce((a, l) => (l.from < a ? l.from : a), first.from), to: due.lines.reduce((a, l) => (l.to > a ? l.to : a), first.to) };
    return SubscriptionService.place(root, pricing, gateway, userId, {
      kind: "students",
      tier: first.tier,
      addon: first.addon,
      cycle: "yearly",
      students: due.students,
      quote: due.quote,
      discountPercent: 0,
      days,
      shownDays: days,
      extraFor: ExtraStudents.toStored(due.lines),
    });
  }

  /** Makes the order (or gives the same one still open again) and, with Razorpay on, its order at Razorpay. */
  private static async place(
    root: string,
    pricing: Pricing,
    gateway: "razorpay" | "test",
    userId: string,
    what: {
      kind: PaymentKind;
      tier: Tier;
      addon: boolean;
      cycle: BillingCycle;
      students: number;
      quote: Quote;
      discountPercent: number;
      /** Days fixed when ordering (the add-on, new students); null for a plan, whose days are set when it is paid. */
      days: { from: string; to: string } | null;
      /** The days the order is shown with. */
      shownDays: { from: string; to: string };
      extraFor?: IExtraLine[];
    }
  ) {
    const { kind, tier, addon, cycle, quote, days } = what;
    // An unpaid test order is dropped at once. An unpaid Razorpay order is kept a day: a payment can still come in for it (webhook).
    const staleBefore = new Date(indiaNow().at.getTime() - UNPAID_GATEWAY_ORDER_HOURS * 3_600_000);
    await SubscriptionPayment.deleteMany({ tenantId: root, status: "created", $or: [{ gateway: "test" }, { orderedAt: { $lt: staleBefore } }] });
    const now = indiaNow();
    // The same order still open (not paid, under a day old, the same price): it is given again, not made again. Two orders for one thing could both be
    // paid (one by a payment still on its way), and the school would be charged twice. One order at Razorpay can only be paid once.
    const open =
      gateway === "razorpay"
        ? await SubscriptionPayment.findOne({
            tenantId: root,
            status: "created",
            gateway: "razorpay",
            gatewayOrderId: { $ne: null },
            kind,
            tier,
            addon,
            cycle,
            amount: quote.total,
            ...(days ? { from: days.from, to: days.to } : {}),
            ...(kind === "students" ? { students: what.students } : {}),
            orderedAt: { $gte: new Date(now.at.getTime() - UNPAID_GATEWAY_ORDER_HOURS * 3_600_000) },
          }).lean()
        : null;
    if (open?.gatewayOrderId) {
      return {
        ...toPaymentDto(open),
        ...what.shownDays,
        razorpay: { keyId: RazorpayService.publicKey(), orderId: open.gatewayOrderId, amountPaise: Math.round(quote.total * 100) },
      };
    }
    const id = new Types.ObjectId();
    const number = `SUB-${now.date.replace(/-/g, "")}-${id.toString().slice(-6).toUpperCase()}`;
    const payment = await SubscriptionPayment.create({
      _id: id,
      tenantId: root,
      number,
      cycle,
      tier,
      addon,
      kind,
      ...(days ? { from: days.from, to: days.to } : {}),
      ...(what.extraFor ? { extraFor: what.extraFor } : {}),
      students: what.students,
      rate: quote.rate,
      amount: quote.total,
      base: quote.base,
      gst: quote.gst,
      gstPercent: pricing.gstPercent,
      discountPercent: what.discountPercent,
      gateway,
      orderedBy: new Types.ObjectId(userId),
      orderedAt: now.at,
    });
    const dto = { ...toPaymentDto(payment.toObject()), ...what.shownDays };
    if (gateway === "test") return dto;

    try {
      const order = await RazorpayService.createOrder(quote.total, number, { school: root, payment: id.toString(), tier, addon: String(addon), kind });
      await SubscriptionPayment.updateOne({ _id: id, tenantId: root }, { $set: { gatewayOrderId: order.id } });
      // What checkout needs: the public key and the order. The secret stays here.
      return { ...dto, razorpay: { keyId: RazorpayService.publicKey(), orderId: order.id, amountPaise: Math.round(quote.total * 100) } };
    } catch (err) {
      await SubscriptionPayment.deleteOne({ _id: id, tenantId: root });
      throw err;
    }
  }

  /**
   * Step 2: the money has come, so the school is covered for the days after what it had. A Razorpay payment is believed only after its signature is
   * checked, before anything is written. The test step (no money) exists only where it is switched on.
   */
  static async confirm(tenantId: string, orderId: string, proof?: { paymentId?: string; signature?: string }) {
    const root = await SubscriptionService.rootOf(tenantId);
    const order = await SubscriptionPayment.findOne({ _id: orderId, tenantId: root }).lean();
    if (!order) throw ApiError.notFound("That payment order was not found.");
    const now = indiaNow();
    const genuine = order.gateway === "razorpay" && !!order.gatewayOrderId && !!proof?.paymentId && RazorpayService.paymentIsGenuine(order.gatewayOrderId, proof.paymentId, proof.signature);

    // Razorpay's webhook often counts the payment a moment before the browser asks. The browser then gets the payment as done (it proves
    // it is the payer by the signature), not an error: the money was taken and the school is covered.
    if (order.status === "paid") {
      if (genuine && order.gatewayPaymentId === proof!.paymentId) return toPaymentDto(order);
      throw ApiError.conflict("This payment is already done.", "ALREADY_PAID");
    }

    if (order.gateway === "razorpay") {
      if (!genuine) {
        // Money may have been taken (the webhook still counts it), or someone sent a made-up proof: worth a look either way.
        reportError(new Error(`A payment could not be checked (${order.number}): ${proof?.paymentId ? "the signature did not match" : "no payment id was sent"}`), { source: "razorpay", tenantId: root });
        throw ApiError.badRequest("The payment could not be checked. If money was taken from you, it will be counted within a few minutes; otherwise try again.", "PAYMENT_NOT_VERIFIED");
      }
      try {
        // Money was taken, so the 30 minutes of the test step do not apply.
        return await SubscriptionService.settle(root, order, proof!.paymentId!, now);
      } catch (err) {
        if ((err as { code?: string }).code !== "ALREADY_PAID") throw err;
        // The webhook won the race by a moment: wait for it to finish covering the days, then answer with the paid payment.
        return SubscriptionService.paidOrder(root, orderId);
      }
    }

    if (!env.paymentTestMode) throw new ApiError(503, "Online payment is not set up yet.", undefined, "PAYMENTS_NOT_READY");
    if (now.at.getTime() - order.orderedAt.getTime() > ORDER_MINUTES * 60_000) {
      throw ApiError.conflict("This payment took too long. Start it again.", "ORDER_EXPIRED");
    }
    return SubscriptionService.settle(root, order, null, now);
  }

  /** A payment another request has just settled, once its days are set (a moment at most). */
  private static async paidOrder(root: string, orderId: string) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const paid = await SubscriptionPayment.findOne({ _id: orderId, tenantId: root, status: "paid" }).lean();
      if (paid && (paid.from || attempt === 9)) return toPaymentDto(paid);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    throw ApiError.conflict("This payment is already done.", "ALREADY_PAID");
  }

  /**
   * Razorpay's webhook says a payment was taken (event `payment.captured` or `order.paid`). It counts exactly as if the browser had confirmed it,
   * and once only: a payment already counted is left alone. False for an order this server did not make (nothing to do).
   */
  static async confirmFromGateway(gatewayOrderId: string, paymentId: string): Promise<boolean> {
    // Spans schools on purpose: the webhook names only Razorpay's order id.
    const order = await SubscriptionPayment.findOne({ gatewayOrderId, gateway: "razorpay" }).setOptions(ALL_TENANTS).lean();
    if (!order) return false;
    if (order.status === "paid") return true;
    try {
      await SubscriptionService.settle(order.tenantId.toString(), order, paymentId, indiaNow());
    } catch (err) {
      if ((err as { code?: string }).code === "ALREADY_PAID") return true;
      throw err;
    }
    return true;
  }

  /** Marks the order paid and covers the school from the day after what it had. Of two calls at once (browser and webhook), one pays. */
  private static async settle(root: string, order: ISubscriptionPayment & { _id: Types.ObjectId }, paymentId: string | null, now: ReturnType<typeof indiaNow>) {
    const paidAlready = () => ApiError.conflict("This payment is already done.", "ALREADY_PAID");
    // Claimed in one step: of two clicks at once, one pays.
    const claimed = await SubscriptionPayment.findOneAndUpdate(
      { _id: order._id, tenantId: root, status: "created" },
      { $set: { status: "paid", paidAt: now.at, ...(paymentId ? { gatewayPaymentId: paymentId } : {}) } }
    );
    if (!claimed) throw paidAlready();

    // New students on a yearly plan cover no new days: the payment counts them (its lines), and the 15 days are looked at again.
    if (order.kind === "students") {
      await ExtraStudents.afterPayment(root, order).catch((err) => reportError(err, { source: "extraStudents", tenantId: root }));
      return toPaymentDto((await SubscriptionPayment.findOne({ _id: order._id, tenantId: root }).lean())!);
    }

    // The money is taken, so it is counted, but a second payment for what the school already has (Basic again, or the add-on again) is told to the
    // owner so it can be refunded or looked at: the order is not made twice any more (order()), so this is only two different prices at once.
    const today = now.date;
    const have = order.tier === "basic" ? await SubscriptionService.runningBasic(root, today, order._id) : null;
    if (have && ((order.kind ?? "plan") === "plan" || have.addonTaken)) {
      reportError(new Error(`A second ${order.kind === "addon" ? "add-on" : "Basic"} payment was taken (${order.number}); the school already had it.`), { source: "subscriptionDuplicate", tenantId: root });
    }

    // The add-on alone covers no new days: the Basic plan's own cover is left as it is, and the features come on from today.
    if (order.kind === "addon" && order.to) {
      const paid = await SubscriptionPayment.findOneAndUpdate({ _id: order._id, tenantId: root }, { $set: { from: later(now.date, order.from ?? null), to: order.to } }, { new: true }).lean();
      await PlanFeatures.sync(root).catch((err) => reportError(err, { source: "planFeatures", tenantId: root }));
      return toPaymentDto(paid!);
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const cover = await SubscriptionService.ensure(root);
      const period = nextPeriod(cover, order.cycle, now.date);
      // Only on top of the cover just read, so two payments never cover the same days.
      const moved = await SchoolSubscription.updateOne({ tenantId: root, paidTill: cover.paidTill }, { $set: { paidTill: period.to, paidCycle: order.cycle } });
      if (moved.matchedCount === 0) continue;
      const paid = await SubscriptionPayment.findOneAndUpdate({ _id: order._id, tenantId: root }, { $set: period }, { new: true }).lean();
      // A plan that begins today changes what the school has now; one that begins later is picked up by the half-hourly sync.
      // The money is taken and the days are covered: a failure here must not look like a failed payment. The half-hourly sync does it again.
      await PlanFeatures.sync(root).catch((err) => reportError(err, { source: "planFeatures", tenantId: root }));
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

  /**
   * The plan of today from a school's paid payments: the one whose days include today; else the one that ended last (the school is overdue on it).
   * The add-on is on when the plan has it, or an add-on payment covers today.
   */
  private static runningOf(mine: StandingPayment[], today: string) {
    const plans = mine.filter((p) => (p.kind ?? "plan") === "plan");
    const running = plans.find((p) => p.from && p.to && p.from <= today && today <= p.to) ?? plans.find((p) => p.to) ?? null;
    const addon = !!running && (!!running.addon || mine.some((p) => p.kind === "addon" && p.from && p.to && p.from <= today && today <= p.to));
    return { running, addon };
  }

  /** The paid payments of the schools, newest first, with only what the plan and the totals need. Every payment, not a page of them. */
  private static async standingPayments(tenantId?: string): Promise<StandingPayment[]> {
    return SubscriptionPayment.find({ status: "paid", ...(tenantId ? { tenantId } : {}) })
      .setOptions(ALL_TENANTS)
      .sort({ paidAt: -1 })
      .select("tenantId kind tier addon cycle from to paidAt amount gst gateway")
      .lean<StandingPayment[]>();
  }

  /** One school's plan today, for its review page: Pro or Basic, with the add-on or not. Null when the school has never paid. */
  static async planOf(schoolId: string) {
    if (!(await Tenant.exists({ _id: schoolId, ...SubscriptionService.schoolFilter }))) throw ApiError.notFound("School not found");
    const today = indiaNow().date;
    const [cover, mine] = await Promise.all([SubscriptionService.ensure(schoolId), SubscriptionService.standingPayments(schoolId)]);
    const { state } = standingOf(cover, today);
    const { running, addon } = SubscriptionService.runningOf(mine, today);
    return { state, tier: running ? (running.tier === "basic" ? ("basic" as const) : ("pro" as const)) : null, addon, cycle: running?.cycle ?? null };
  }

  /**
   * The super admin's money page: the latest 500 paid payments of every school (newest first), the totals over all of them, and where each school
   * stands: its running plan (Pro, Basic, add-on), the day it renews, and what it paid last. A test payment (no money moved) is listed but not added
   * to the money.
   */
  static async payments() {
    const today = indiaNow().date;
    const { items: schools } = await SubscriptionService.schools();
    const everything = await SubscriptionService.standingPayments();
    const latest = await SubscriptionPayment.find({ status: "paid" }).setOptions(ALL_TENANTS).sort({ paidAt: -1 }).limit(500).lean();
    const nameOf = new Map(schools.map((s) => [s.id, s.name]));

    const payments = latest.map((p) => ({ ...toPaymentDto(p), schoolId: p.tenantId.toString(), school: nameOf.get(p.tenantId.toString()) ?? "-", gatewayPaymentId: p.gatewayPaymentId }));
    const month = today.slice(0, 7);
    const real = everything.filter((p) => p.gateway !== "test");
    const thisMonth = real.filter((p) => p.paidAt && indiaDay(p.paidAt).startsWith(month));
    const sum = (rows: StandingPayment[], pick: (p: StandingPayment) => number) => rows.reduce((total, p) => total + pick(p), 0);

    const pricing = await PricingService.get();
    const standings = await Promise.all(schools.map(async (school) => {
      const mine = everything.filter((p) => p.tenantId.toString() === school.id);
      const { running, addon } = SubscriptionService.runningOf(mine, today);
      const renewsOn = school.state === "free" ? school.freeTill : school.validTill;
      // Students added after a yearly plan, not paid for yet: how many, the last day, and whether it is past (only shown, nothing switched off).
      const extra = mine.some((p) => p.to && p.to >= today && p.cycle === "yearly") ? await ExtraStudents.due(school.id, pricing, async () => school.students, { write: false, today }) : null;
      return {
        id: school.id,
        name: school.name,
        state: school.state,
        students: school.students,
        tier: running ? (running.tier === "basic" ? "basic" : "pro") : null,
        addon,
        cycle: running?.cycle ?? null,
        from: running?.from ?? null,
        to: running?.to ?? null,
        renewsOn,
        daysLeft: daysBetween(today, renewsOn),
        lastPaid: mine[0] ? { on: mine[0].paidAt ? indiaDay(mine[0].paidAt) : null, amount: mine[0].amount } : null,
        extraStudents: extra ? { students: extra.students, amount: extra.quote.total, payBy: extra.payBy, overdue: extra.overdue } : null,
      };
    }));

    return {
      totals: {
        payments: real.length,
        collected: sum(real, (p) => p.amount),
        gst: sum(real, (p) => p.gst ?? 0),
        thisMonth: sum(thisMonth, (p) => p.amount),
        thisMonthCount: thisMonth.length,
      },
      schools: standings,
      payments,
    };
  }

  static async setFreeTill(schoolId: string, freeTill: string): Promise<void> {
    if (!(await Tenant.exists({ _id: schoolId, ...SubscriptionService.schoolFilter }))) throw ApiError.notFound("School not found");
    await SubscriptionService.ensure(schoolId);
    await SchoolSubscription.updateOne({ tenantId: schoolId }, { $set: { freeTill } });
  }
}
