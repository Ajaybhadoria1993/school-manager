import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_LINE_NAME, MAX_NOTE, PAY_MODES, PERSON_TYPES, type PayMode, type PersonType } from "../constants";

export interface IPerson {
  userId: Types.ObjectId;
  name: string;
}

/**
 * One person's salary for one month (docs/accounts.md > Payroll). Made as a draft from the person's salary structure and their attendance; the
 * accountant may change the unpaid days and add bonus or advance lines while it is a draft; then it is paid. Every figure is kept on the slip as
 * it was worked out, so a later change of the structure never rewrites an old month. Never deleted: a paid slip that was wrong is re-opened with a reason.
 */
export interface IPayslip {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
  number: string;
  /** "2026-12". */
  month: string;
  personType: PersonType;
  personId: Types.ObjectId;
  /** The login of the person (their own slips are read with it); null when they have none. */
  userId: Types.ObjectId | null;
  name: string;
  post: string;
  employeeCode: string | null;
  daysInMonth: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  notEmployedDays: number;
  paidLeaves: number;
  /** The accountant's own number of unpaid days, or null: the attendance decides. */
  unpaidDaysOverride: number | null;
  unpaidDays: number;
  basic: number;
  allowances: { name: string; amount: number }[];
  gross: number;
  lossOfPay: number;
  deductions: { name: string; amount: number }[];
  adjustments: { name: string; amount: number }[];
  net: number;
  note: string | null;
  status: "draft" | "paid";
  paid: { on: Date; mode: PayMode; reference: string | null; by: IPerson; at: Date } | null;
  /** Each time a paid slip was opened again: when, by whom and why. */
  reopened: { at: Date; by: IPerson; reason: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema<IPerson>({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });
const line = new Schema({ name: { type: String, required: true, trim: true, maxlength: MAX_LINE_NAME }, amount: { type: Number, required: true } }, { _id: false });

const payslipSchema = new Schema<IPayslip>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    seq: { type: Number, required: true, min: 1, immutable: true },
    number: { type: String, required: true, immutable: true },
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/, immutable: true },
    personType: { type: String, enum: PERSON_TYPES, required: true, immutable: true },
    personId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true },
    post: { type: String, required: true },
    employeeCode: { type: String, default: null },
    daysInMonth: { type: Number, required: true },
    presentDays: { type: Number, required: true, default: 0 },
    absentDays: { type: Number, required: true, default: 0 },
    leaveDays: { type: Number, required: true, default: 0 },
    notEmployedDays: { type: Number, required: true, default: 0 },
    paidLeaves: { type: Number, required: true, default: 1 },
    unpaidDaysOverride: { type: Number, default: null, min: 0 },
    unpaidDays: { type: Number, required: true, default: 0 },
    basic: { type: Number, required: true, min: 0 },
    allowances: { type: [line], default: [] },
    gross: { type: Number, required: true, min: 0 },
    lossOfPay: { type: Number, required: true, min: 0 },
    deductions: { type: [line], default: [] },
    adjustments: { type: [line], default: [] },
    net: { type: Number, required: true, min: 0 },
    note: { type: String, trim: true, maxlength: MAX_NOTE, default: null },
    status: { type: String, enum: ["draft", "paid"], default: "draft" },
    paid: {
      type: new Schema({ on: { type: Date, required: true }, mode: { type: String, enum: PAY_MODES, required: true }, reference: { type: String, default: null }, by: { type: personSchema, required: true }, at: { type: Date, required: true } }, { _id: false }),
      default: null,
    },
    reopened: { type: [new Schema({ at: { type: Date, required: true }, by: { type: personSchema, required: true }, reason: { type: String, required: true, maxlength: MAX_NOTE } }, { _id: false })], default: [] },
  },
  { timestamps: true }
);
payslipSchema.plugin(tenantScope);
payslipSchema.index({ tenantId: 1, month: 1, personType: 1, personId: 1 }, { unique: true, name: "one_slip_per_person_and_month" });
payslipSchema.index({ tenantId: 1, academicYearId: 1, seq: 1 }, { unique: true });
payslipSchema.index({ tenantId: 1, userId: 1, month: -1 });

export const Payslip = model<IPayslip>("Payslip", payslipSchema);
