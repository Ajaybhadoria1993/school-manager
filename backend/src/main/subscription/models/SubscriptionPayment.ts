import { Schema, model, models, type Model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { BILLING_CYCLES, TIERS, type BillingCycle, type Tier } from "../constants";

/** An order of the school's subscription, and once paid, its receipt. The amount is fixed when the order is made. */
export interface ISubscriptionPayment {
  tenantId: Types.ObjectId;
  number: string;
  cycle: BillingCycle;
  students: number;
  /** Pro or Basic, and for Basic whether the all-features add-on was taken. Missing (or "standard", its first name) on an older payment: Pro. */
  tier: Tier;
  addon: boolean;
  /**
   * "plan": a plan for its days (the usual payment). "addon": the all-features add-on taken for the rest of a Basic plan that is running; it
   * covers no new days, only switches the features on until the Basic plan's last day. "students": the students added after a yearly plan (or a
   * yearly add-on) was paid, for its months left (`extraFor`); no new days either. Missing on an older payment: "plan".
   */
  kind: PaymentKind;
  rate: number;
  /** What was charged: the price and the GST on it. `base` and `gst` are missing on an older payment, whose amount had no GST. */
  amount: number;
  base?: number;
  gst?: number;
  gstPercent?: number;
  discountPercent: number;
  status: "created" | "paid";
  /** "test" until Razorpay is added, whose order and payment ids then go below. */
  gateway: "test" | "razorpay";
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  /** The days it covers, set when it is paid. */
  from: string | null;
  to: string | null;
  orderedBy: Types.ObjectId;
  orderedAt: Date;
  paidAt: Date | null;
  /** Only on a "students" payment: for each yearly payment the new students were added to, how many, at its rate, for how many months. */
  extraFor?: IExtraLine[];
}

export const PAYMENT_KINDS = ["plan", "addon", "students"] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

/** New students paid for on one yearly payment (a Pro plan, Basic with the add-on, or the add-on for the rest of a Basic plan). */
export interface IExtraLine {
  /** The yearly payment whose students these add to. */
  payment: Types.ObjectId;
  students: number;
  /** That payment's own rate for a student a month. */
  rate: number;
  months: number;
  from: string;
  to: string;
}

const extraLineSchema = new Schema<IExtraLine>(
  {
    payment: { type: Schema.Types.ObjectId, required: true },
    students: { type: Number, required: true },
    rate: { type: Number, required: true },
    months: { type: Number, required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
  },
  { _id: false }
);

const subscriptionPaymentSchema = new Schema<ISubscriptionPayment>(
  {
    number: { type: String, required: true },
    cycle: { type: String, enum: BILLING_CYCLES, required: true },
    students: { type: Number, required: true },
    tier: { type: String, enum: TIERS, default: "pro" },
    addon: { type: Boolean, default: false },
    kind: { type: String, enum: PAYMENT_KINDS, default: "plan" },
    rate: { type: Number, required: true },
    amount: { type: Number, required: true },
    base: { type: Number },
    gst: { type: Number },
    gstPercent: { type: Number },
    discountPercent: { type: Number, default: 0 },
    status: { type: String, enum: ["created", "paid"], default: "created" },
    gateway: { type: String, enum: ["test", "razorpay"], default: "test" },
    gatewayOrderId: { type: String, default: null },
    gatewayPaymentId: { type: String, default: null },
    from: { type: String, default: null },
    to: { type: String, default: null },
    orderedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderedAt: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    extraFor: { type: [extraLineSchema], default: undefined },
  },
  { timestamps: true }
);

subscriptionPaymentSchema.plugin(tenantScope);
subscriptionPaymentSchema.index({ tenantId: 1, status: 1, paidAt: -1 });
// Razorpay's webhook names only its own order id.
subscriptionPaymentSchema.index({ gatewayOrderId: 1 }, { sparse: true });

export const SubscriptionPayment =
  (models.SubscriptionPayment as Model<ISubscriptionPayment>) ?? model<ISubscriptionPayment>("SubscriptionPayment", subscriptionPaymentSchema);
