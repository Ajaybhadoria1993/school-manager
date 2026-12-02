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
  /** The day ("2026-11-28") the reminders last went: once a day (services/feeReminders.job.ts). */
  lastRunOn?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const days = { type: Number, default: null, min: 1, max: MAX_REMINDER_DAYS };

const reminderSchema = new Schema<IFeeReminder>({ beforeDays: days, everyDays: days, lastRunOn: { type: String, default: null } }, { timestamps: true });

reminderSchema.plugin(tenantScope);
reminderSchema.index({ tenantId: 1 }, { unique: true, name: "one_fee_reminder_per_school" });

export const FeeReminder = model<IFeeReminder>("FeeReminder", reminderSchema);
