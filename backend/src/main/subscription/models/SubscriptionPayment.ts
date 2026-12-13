import { Schema, model, models, type Model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { BILLING_CYCLES, type BillingCycle } from "../constants";

/** An order of the school's subscription, and once paid, its receipt. The amount is fixed when the order is made. */
export interface ISubscriptionPayment {
  tenantId: Types.ObjectId;
  number: string;
  cycle: BillingCycle;
  students: number;
  rate: number;
  amount: number;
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
    rate: { type: Number, required: true },
    amount: { type: Number, required: true },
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

export const SubscriptionPayment =
  (models.SubscriptionPayment as Model<ISubscriptionPayment>) ?? model<ISubscriptionPayment>("SubscriptionPayment", subscriptionPaymentSchema);
