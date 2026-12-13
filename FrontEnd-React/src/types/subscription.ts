/** The school's subscription for the software (backend: main/subscription, docs/subscription.md). Days are "2027-03-04". */

export type BillingCycle = "monthly" | "yearly";
export type SubscriptionState = "free" | "paid" | "due";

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

/** A school on the super admin's Plan page. rate and monthly are null while no price is set. */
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
  rate: number;
  amount: number;
  discountPercent: number;
  status: "created" | "paid";
  gateway: "test" | "razorpay";
  from: string | null;
  to: string | null;
  paidOn: string | null;
}

export type SubscriptionOrder = Omit<SubscriptionPayment, "from" | "to"> & Period;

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
  canPay: boolean;
  testMode: boolean;
  payments: SubscriptionPayment[];
}
