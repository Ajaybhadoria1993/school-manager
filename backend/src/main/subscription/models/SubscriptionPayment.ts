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
   * covers no new days, only switches the features on until the Basic plan's last day. Missing on an older payment: "plan".
   */
  kind: "plan" | "addon";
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
}

const subscriptionPaymentSchema = new Schema<ISubscriptionPayment>(
  {
    number: { type: String, required: true },
    cycle: { type: String, enum: BILLING_CYCLES, required: true },
    students: { type: Number, required: true },
    tier: { type: String, enum: TIERS, default: "pro" },
    addon: { type: Boolean, default: false },
    kind: { type: String, enum: ["plan", "addon"], default: "plan" },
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
  },
  { timestamps: true }
);

subscriptionPaymentSchema.plugin(tenantScope);
subscriptionPaymentSchema.index({ tenantId: 1, status: 1, paidAt: -1 });
// Razorpay's webhook names only its own order id.
subscriptionPaymentSchema.index({ gatewayOrderId: 1 }, { sparse: true });

export const SubscriptionPayment =
  (models.SubscriptionPayment as Model<ISubscriptionPayment>) ?? model<ISubscriptionPayment>("SubscriptionPayment", subscriptionPaymentSchema);
