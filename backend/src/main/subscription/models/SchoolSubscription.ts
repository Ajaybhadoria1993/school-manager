import { Schema, model, models, type Model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { BILLING_CYCLES, type BillingCycle } from "../constants";

/** How long a school is covered. One per school (its own record, not each medium's). Days are Indian calendar days, "2027-03-04". */
export interface ISchoolSubscription {
  tenantId: Types.ObjectId;
  /** The last free day. */
  freeTill: string;
  /** The last paid day; null before the first payment. */
  paidTill: string | null;
  /** What the last payment was, which says how early to warn. */
  paidCycle: BillingCycle | null;
  /**
   * The first day the school had more active students than its yearly plan is paid for; null while it has not. They are to be paid within
   * EXTRA_PAY_DAYS of it. Kept by ExtraStudents.track (half-hourly, and when the Subscription page or an order looks).
   */
  extraSince?: string | null;
}

const schoolSubscriptionSchema = new Schema<ISchoolSubscription>(
  {
    freeTill: { type: String, required: true },
    paidTill: { type: String, default: null },
    paidCycle: { type: String, enum: [...BILLING_CYCLES, null], default: null },
    extraSince: { type: String, default: null },
  },
  { timestamps: true }
);

schoolSubscriptionSchema.plugin(tenantScope);
schoolSubscriptionSchema.index({ tenantId: 1 }, { unique: true });

export const SchoolSubscription =
  (models.SchoolSubscription as Model<ISchoolSubscription>) ?? model<ISchoolSubscription>("SchoolSubscription", schoolSubscriptionSchema);
