/** The school's subscription for the software (backend: main/subscription, docs/subscription.md). Days are "2027-03-04". */

export type BillingCycle = "monthly" | "yearly";
/** Pro: every feature, a price for each student. Basic: a flat yearly price; uploads, WhatsApp and bus tracking are off unless the add-on is taken. */
export type Tier = "pro" | "basic";
export type SubscriptionState = "free" | "paid" | "due";
export type PaymentKind = "plan" | "addon" | "students";

/** New students on one yearly payment: how many over what it covers, at its rate, for its months left (a part of a month is a whole one). */
export interface ExtraLine {
  payment: string;
  tier: Tier;
  addon: boolean;
  /** "plan": a Pro yearly plan or Basic with the add-on; "addon": the add-on bought for the rest of a Basic plan. */
  kind: "plan" | "addon";
  paidFor: number;
  students: number;
  rate: number;
  months: number;
  from: string;
  to: string;
  base: number;
}

/** A student added after the last payment. */
export interface NewStudent {
  id: string;
  name: string;
  admissionNumber: string;
  addedOn: string;
}

/**
 * The students added since the last payment (the latest 50 of `total`). Monthly: `next` is the next payment, which counts them. Yearly: `billOn`
 * is set in the plan's first 15 days (or before it starts), the day they are counted and billed.
 */
export interface NewStudentsInfo {
  cycle: BillingCycle;
  since: string;
  total: number;
  students: NewStudent[];
  next: { on: string; students: number; quote: Quote } | null;
  billOn: string | null;
}

/** What the school owes for students added after paying for a year: to be paid by `payBy` (15 days), overdue after it (warnings only). */
export interface ExtraStudentsDue {
  students: number;
  since: string;
  payBy: string;
  overdue: boolean;
  lines: ExtraLine[];
  quote: Quote;
}

export interface PriceSlab {
  /** The most students this rate covers; null on the last slab. */
  upTo: number | null;
  /** Rupees for each student for one month. */
  rate: number;
}

export interface Pricing {
  slabs: PriceSlab[];
  yearlyDiscountPercent: number;
  freeMonths: number;
}

/** The Basic plan, its all-features add-on and the GST on every price (super admin, `/plans/offers`). Null: not offered. */
export interface Offers {
  basicYearly: number | null;
  /** Rupees for each student for one month. */
  addonRate: number | null;
  gstPercent: number;
}

/** What one payment asks: the price, the GST on it and the total charged. */
export interface Quote {
  rate: number;
  base: number;
  gst: number;
  total: number;
}

/** The prices a school can pick from. Null where a plan is not offered. */
export interface SubscriptionPlans {
  gstPercent: number;
  pro: { monthly: Quote | null; yearly: Quote | null };
  basic: { yearly: Quote | null; yearlyWithAddon: Quote | null; addonRate: number | null } | null;
}

/** A school on the super admin's Plan page. rate and monthly are null while no price is set. */
/** One school's plan today (its review page): Pro or Basic with the add-on or not; no tier while it has never paid. */
export interface SchoolPlan {
  state: SubscriptionState;
  tier: Tier | null;
  addon: boolean;
  cycle: BillingCycle | null;
}

export interface SchoolPlanRow {
  id: string;
  name: string;
  students: number;
  rate: number | null;
  monthly: number | null;
  state: SubscriptionState;
  freeTill: string;
  paidTill: string | null;
  validTill: string;
}

/** One paid payment on the super admin's money page. */
export interface PaymentRow extends SubscriptionPayment {
  schoolId: string;
  school: string;
  /** Razorpay's payment id; null for a test payment. */
  gatewayPaymentId: string | null;
}

/** Where a school stands: its plan of today, the add-on, and the day it renews. */
export interface SchoolStanding {
  id: string;
  name: string;
  state: SubscriptionState;
  students: number;
  /** Null while the school has never paid (it is in its free time). */
  tier: Tier | null;
  addon: boolean;
  cycle: BillingCycle | null;
  from: string | null;
  to: string | null;
  /** The day the free time or the paid plan ends: when the school has to pay again. */
  renewsOn: string;
  daysLeft: number;
  lastPaid: { on: string | null; amount: number } | null;
  /** Students added after a yearly plan, not paid for yet (only shown: nothing is switched off). */
  extraStudents?: { students: number; amount: number; payBy: string; overdue: boolean } | null;
}

export interface PaymentsOverview {
  totals: { payments: number; collected: number; gst: number; thisMonth: number; thisMonthCount: number };
  schools: SchoolStanding[];
  payments: PaymentRow[];
}

export interface Period {
  from: string;
  to: string;
}

/** A paid plan and its days. */
export interface PlanPeriod extends Period {
  cycle: BillingCycle;
}

export interface SubscriptionPayment {
  id: string;
  number: string;
  cycle: BillingCycle;
  students: number;
  /** Missing on an older payment: Pro, no add-on, no GST. */
  tier?: Tier;
  addon?: boolean;
  /**
   * "addon": the all-features add-on taken for the rest of a running Basic plan (no new days). "students": the students added after a yearly
   * plan was paid, for its months left (`extraFor`). Missing: a plan.
   */
  kind?: PaymentKind;
  /** Only on a "students" payment: for each yearly payment, how many new students, at its rate, for how many months. */
  extraFor?: { students: number; rate: number; months: number; from: string; to: string }[];
  rate: number;
  /** What was charged. `base` and `gst` are the price and the GST in it. */
  amount: number;
  base?: number;
  gst?: number;
  gstPercent?: number;
  discountPercent: number;
  status: "created" | "paid";
  gateway: "test" | "razorpay";
  from: string | null;
  to: string | null;
  paidOn: string | null;
}

/** What Razorpay checkout needs, given when the school pays through Razorpay (and not in the test step). */
export interface RazorpayOrder {
  keyId: string;
  orderId: string;
  amountPaise: number;
}

export type SubscriptionOrder = Omit<SubscriptionPayment, "from" | "to"> & Period & { razorpay?: RazorpayOrder };

export interface SubscriptionOverview {
  students: number;
  priceSet: boolean;
  rate: number | null;
  monthly: number | null;
  yearly: number | null;
  yearlyDiscountPercent: number;
  state: SubscriptionState;
  plan: "free" | BillingCycle;
  /** The day the free time started. */
  freeFrom: string;
  freeTill: string;
  paidTill: string | null;
  /** The paid plan of today, and those paid for that start later. */
  running: PlanPeriod | null;
  upcoming: PlanPeriod[];
  validTill: string;
  daysLeft: number;
  next: { monthly: Period; yearly: Period };
  /** Missing before the server knows the Basic plan: only the Pro cards are shown. */
  plans?: SubscriptionPlans;
  /** The add-on for the rest of the Basic plan running now: until when, the months left and the price. Null when there is nothing to add. */
  /** The Basic plan already paid for (running, or starting later) and whether it has the add-on. Null when there is none: then Basic can be bought. */
  basicPaid?: { from: string; to: string; addonTill: string | null; addonTaken: boolean } | null;
  addonNow?: {
    from: string;
    startsLater: boolean;
    until: string;
    months: number;
    rate: number;
    /** The rest of the plan, from `from` to `until`. */
    quote: Quote;
    /** The add-on is on already till this day (paid month by month); null when it is not. */
    onTill: string | null;
    /** One month, when more than a month is left. */
    monthly: { from: string; to: string; quote: Quote } | null;
  } | null;
  /** Students added after a yearly plan was paid; null when there are none. Missing from an older server. */
  extraStudents?: ExtraStudentsDue | null;
  /** Who was added since the last payment that counted the students, and on what day. Null when nobody. */
  newStudents?: NewStudentsInfo | null;
  canPay: boolean;
  testMode: boolean;
  payments: SubscriptionPayment[];
}
