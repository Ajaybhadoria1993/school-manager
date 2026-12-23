import { Schema, model, Types } from "mongoose";
import { STAFF_MEMBER_ROLE_KEYS } from "../../staff/constants";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const PAID_LEAVE_PEOPLE = ["teacher", "staff"] as const;
export type PaidLeavePerson = (typeof PAID_LEAVE_PEOPLE)[number];
/** The most paid days of leave a year one rule may give (a guard against a slip of the finger). */
export const MAX_PAID_LEAVE_DAYS = 100;
/** The most paid days one month may hold, and what a half day may cost: nothing, half a day's pay, or a whole day's. */
export const MAX_PAID_PER_MONTH = 31;
export const HALF_DAY_CUTS = [0, 0.5, 1] as const;

/**
 * The school's paid leave rule (2026-12-23, the owner): how many days of leave a year are paid for its teachers, for its staff (a role may have its
 * own number) and, on top of those, extra days for one person. One record for the school; it is written whole each time. Until the school sets it
 * nothing is said of paid leave, and the salary keeps the number of paid leaves a month it already had.
 * Year-free on purpose: the rule stays from one session to the next until the school changes it (see YEAR_FREE_MODELS).
 */
export interface IPaidLeaveRule {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  teacherDays: number;
  /** Most paid days in one month (null: no limit a month). */
  teacherPerMonth: number | null;
  staffDays: number;
  staffPerMonth: number | null;
  roles: { role: string; days: number; perMonth: number | null }[];
  extras: { personType: PaidLeavePerson; personId: Types.ObjectId; days: number }[];
  /** What a half day costs in pay (a share of a day: 0, 0.5 or 1), and whether it first takes half a day from the paid leave. */
  halfDayCut: number;
  halfDayUsesLeave: boolean;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const paidLeaveRuleSchema = new Schema<IPaidLeaveRule>(
  {
    teacherDays: { type: Number, required: true, min: 0, max: MAX_PAID_LEAVE_DAYS, default: 0 },
    teacherPerMonth: { type: Number, min: 0, max: MAX_PAID_PER_MONTH, default: null },
    staffDays: { type: Number, required: true, min: 0, max: MAX_PAID_LEAVE_DAYS, default: 0 },
    staffPerMonth: { type: Number, min: 0, max: MAX_PAID_PER_MONTH, default: null },
    roles: [
      {
        _id: false,
        role: { type: String, enum: STAFF_MEMBER_ROLE_KEYS, required: true },
        days: { type: Number, required: true, min: 0, max: MAX_PAID_LEAVE_DAYS },
        perMonth: { type: Number, min: 0, max: MAX_PAID_PER_MONTH, default: null },
      },
    ],
    extras: [
      {
        _id: false,
        personType: { type: String, enum: PAID_LEAVE_PEOPLE, required: true },
        personId: { type: Schema.Types.ObjectId, required: true },
        days: { type: Number, required: true, min: 0, max: MAX_PAID_LEAVE_DAYS },
      },
    ],
    halfDayCut: { type: Number, enum: HALF_DAY_CUTS, default: 0 },
    halfDayUsesLeave: { type: Boolean, default: false },
    updatedBy: { type: String, default: "" },
  },
  { timestamps: true }
);

paidLeaveRuleSchema.plugin(tenantScope);
paidLeaveRuleSchema.index({ tenantId: 1 }, { unique: true, name: "one_paid_leave_rule_per_school" });

export const PaidLeaveRule = model<IPaidLeaveRule>("PaidLeaveRule", paidLeaveRuleSchema);
