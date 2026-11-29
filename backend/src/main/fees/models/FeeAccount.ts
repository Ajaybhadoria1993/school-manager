import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { LINE_KINDS, MAX_NOTE, MAX_REFERENCE, PAYMENT_MODES, STUDENT_TYPES, type PaymentMode, type StudentType } from "../constants";
import type { LineKind } from "../services/accountCalc";

/** One fee a student owes (services/accountCalc.ts). Days are kept as midnight UTC of that day. */
export interface IFeeLine {
  _id: Types.ObjectId;
  kind: LineKind;
  /** The class's fee it came from; null for an instalment of the yearly fee or a fee written for this student. */
  itemId: Types.ObjectId | null;
  name: string;
  dueDate: Date;
  amount: number;
  optional: boolean;
  /** The day it came into force: a fee in force on its date and passed is not re-priced. */
  since: Date;
}

export interface Person {
  userId: Types.ObjectId;
  name: string;
}

/** Why and when something was cancelled, and by whom. */
export interface ICancel {
  at: Date;
  by: Person;
  reason: string;
}

export interface IAllocation {
  lineId: Types.ObjectId;
  /** The fee's name as it was on the receipt (the line may be renamed later). */
  name: string;
  amount: number;
  /** Discount given for paying at once, settled on this fee by this receipt. */
  off: number;
}

/** Money received: one receipt. Never deleted; a wrong one is cancelled with a reason. */
export interface IFeePayment {
  _id: Types.ObjectId;
  seq: number;
  number: string;
  paidOn: Date;
  mode: PaymentMode;
  reference: string | null;
  amount: number;
  note: string | null;
  allocations: IAllocation[];
  /** "upload": entered from an Excel file (so the same file uploaded twice adds nothing twice). */
  source: "entry" | "upload";
  receivedBy: Person;
  createdAt: Date;
  cancelled: ICancel | null;
}

/** Money given back to the family (caution money, an advance). Never deleted; cancelled with a reason. */
export interface IFeeRefund {
  _id: Types.ObjectId;
  paidOn: Date;
  mode: PaymentMode;
  reference: string | null;
  amount: number;
  note: string;
  by: Person;
  createdAt: Date;
  cancelled: ICancel | null;
}

/**
 * A student's fees for one session: what they owe (lines), what they paid (receipts) and what was given back. Paid and due are worked out
 * from the receipts every time (never stored), so they cannot disagree.
 */
export interface IFeeAccount {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** The class the fees are of (the student's class of that session). */
  classId: Types.ObjectId;
  /** New students pay the admission fees. */
  type: StudentType;
  /** The school wrote this student's fees: a change of the class's fees leaves them alone. */
  custom: boolean;
  discount: { mode: "percent" | "amount"; value: number; reason: string; by: Person; at: Date } | null;
  lines: IFeeLine[];
  payments: IFeePayment[];
  refunds: IFeeRefund[];
  /** The final figure the school decided for a student who left. */
  settlement: { total: number; note: string; by: Person; at: Date } | null;
  createdAt: Date;
  updatedAt: Date;
}

const person = new Schema<Person>({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });
const cancel = new Schema<ICancel>({ at: { type: Date, required: true }, by: { type: person, required: true }, reason: { type: String, required: true, maxlength: MAX_NOTE } }, { _id: false });

const lineSchema = new Schema<IFeeLine>({
  kind: { type: String, enum: LINE_KINDS, required: true },
  itemId: { type: Schema.Types.ObjectId, default: null },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  dueDate: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 },
  optional: { type: Boolean, default: false },
  since: { type: Date, required: true },
});

const allocationSchema = new Schema<IAllocation>(
  {
    lineId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    off: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const paymentSchema = new Schema<IFeePayment>({
  seq: { type: Number, required: true },
  number: { type: String, required: true },
  paidOn: { type: Date, required: true },
  mode: { type: String, enum: PAYMENT_MODES, required: true },
  reference: { type: String, default: null, maxlength: MAX_REFERENCE },
  amount: { type: Number, required: true, min: 0.01 },
  note: { type: String, default: null, maxlength: MAX_NOTE },
  allocations: { type: [allocationSchema], required: true },
  source: { type: String, enum: ["entry", "upload"], default: "entry" },
  receivedBy: { type: person, required: true },
  createdAt: { type: Date, required: true },
  cancelled: { type: cancel, default: null },
});

const refundSchema = new Schema<IFeeRefund>({
  paidOn: { type: Date, required: true },
  mode: { type: String, enum: PAYMENT_MODES, required: true },
  reference: { type: String, default: null, maxlength: MAX_REFERENCE },
  amount: { type: Number, required: true, min: 0.01 },
  note: { type: String, required: true, maxlength: MAX_NOTE },
  by: { type: person, required: true },
  createdAt: { type: Date, required: true },
  cancelled: { type: cancel, default: null },
});

const accountSchema = new Schema<IFeeAccount>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    type: { type: String, enum: STUDENT_TYPES, required: true, default: "new" },
    custom: { type: Boolean, default: false },
    discount: {
      type: new Schema(
        {
          mode: { type: String, enum: ["percent", "amount"], required: true },
          value: { type: Number, required: true, min: 0.01 },
          reason: { type: String, required: true, maxlength: MAX_NOTE },
          by: { type: person, required: true },
          at: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    lines: { type: [lineSchema], default: [] },
    payments: { type: [paymentSchema], default: [] },
    refunds: { type: [refundSchema], default: [] },
    settlement: {
      type: new Schema(
        { total: { type: Number, required: true, min: 0 }, note: { type: String, required: true, maxlength: MAX_NOTE }, by: { type: person, required: true }, at: { type: Date, required: true } },
        { _id: false }
      ),
      default: null,
    },
  },
  // Two receipts for one student at the same moment: the second save is refused and made again on the fresh record.
  { timestamps: true, optimisticConcurrency: true }
);

accountSchema.plugin(tenantScope);
accountSchema.index({ tenantId: 1, academicYearId: 1, studentId: 1 }, { unique: true, name: "one_fee_account_per_student_and_year" });
// A class's list.
accountSchema.index({ tenantId: 1, academicYearId: 1, classId: 1 });
// "What came in today?"
accountSchema.index({ tenantId: 1, "payments.paidOn": 1 });
// A student's accounts across the years (earlier dues).
accountSchema.index({ tenantId: 1, studentId: 1 });

export const FeeAccount = model<IFeeAccount>("FeeAccount", accountSchema);
