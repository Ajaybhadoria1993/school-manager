import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_REMINDER_DAYS } from "../constants";

/**
 * When a school wants a parent reminded of a fee's due date: some days before it, and every so many days after it until the fee is paid
 * (null = that part is off). A due date only reminds: nothing extra is charged for paying later. One record for each school; it is not
 * about one session.
 */
export interface IFeeReminder {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  beforeDays: number | null;
  everyDays: number | null;
  /** A late fine (2026-12-07, owner: optional, switched on by the school; services/fines.ts). Null: no fine. */
  lateFine?: { per: "day" | "month" | "year"; amount: number; graceDays: number; max: number | null } | null;
  /**
   * The logins the school admin gave the power to confirm the fees that came into a new session for single students (2026-12-30, owner: a
   * teacher, the accountant, the principal, whoever the admin likes). The school admin always may (services/feeConfirm.service.ts).
   */
  confirmBy?: Types.ObjectId[];
  /** The day ("2026-11-28") the reminders last went: once a day (services/feeReminders.job.ts). */
  lastRunOn?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const days = { type: Number, default: null, min: 1, max: MAX_REMINDER_DAYS };

const lateFineSchema = new Schema(
  {
    per: { type: String, enum: ["day", "month", "year"], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    graceDays: { type: Number, default: 0, min: 0, max: 365 },
    max: { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const reminderSchema = new Schema<IFeeReminder>(
  { beforeDays: days, everyDays: days, lateFine: { type: lateFineSchema, default: null }, confirmBy: { type: [Schema.Types.ObjectId], default: [] }, lastRunOn: { type: String, default: null } },
  { timestamps: true }
);

reminderSchema.plugin(tenantScope);
reminderSchema.index({ tenantId: 1 }, { unique: true, name: "one_fee_reminder_per_school" });

export const FeeReminder = model<IFeeReminder>("FeeReminder", reminderSchema);
