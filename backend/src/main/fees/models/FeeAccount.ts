import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { LINE_KINDS, MAX_NOTE, MAX_REFERENCE, STORED_MODES, STUDENT_TYPES, type StoredMode, type StudentType } from "../constants";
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
  /** A late fine the cashier added by hand with a payment (never worked out or dropped by the school's late-fine rule). */
  manual?: boolean;
  /** The name of whoever put that late fine on, kept so the school can see it. */
  addedBy?: string;
  /** An earlier session's due moved in (kind "previous"): the move's key, so the same move never adds the fee twice (services/dues.ts). */
  key?: string;
}

export interface Person {
  userId: Types.ObjectId;
  name: string;
}

/** "changed": the school wrote other fees for the student instead of keeping these or taking them away. */
export const REVIEW_STATES = ["waiting", "kept", "stopped", "changed"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];
export interface IFeeReview {
  from: string;
  state: ReviewState;
  by: Person | null;
  at: Date | null;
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
  /** Placed later from the receipt's advance (a fee that came after the money), not when it was paid. */
  fromAdvance?: boolean;
}

/**
 * A cheque or a demand draft (2026-12-07, owner): "pending" until the school marks it cleared; it puts nothing on the fees until then. Cleared,
 * its money goes on the fees of that day (any over is advance). Bounced, the receipt is cancelled. Null: counted at once (cash, UPI, an upload).
 */
export interface IClearance {
  status: "pending" | "cleared" | "bounced";
  /** The day it was cleared or bounced. */
  on: Date | null;
  by: Person | null;
}

/** Money received: one receipt. Never deleted; a wrong one is cancelled with a reason. */
export interface IFeePayment {
  _id: Types.ObjectId;
  seq: number;
  number: string;
  paidOn: Date;
  mode: StoredMode;
  reference: string | null;
  amount: number;
  note: string | null;
  /** Where its money went. What is not on a fee is the student's advance (services/accountCalc.ts purseOf). */
  allocations: IAllocation[];
  clearance: IClearance | null;
  /** A cheque for the whole yearly fee at once: placed with that discount when it is cleared. */
  once: boolean;
  /** "upload": entered from an Excel file (so the same file uploaded twice adds nothing twice). "carried": an earlier year's advance. */
  source: "entry" | "upload" | "carried";
  /** The page that sent it: sent again, the same receipt comes back (null for an uploaded row and older receipts). */
  key: string | null;
  receivedBy: Person;
  createdAt: Date;
  cancelled: ICancel | null;
}

/**
 * What this session left unpaid, moved into a later one (2026-12-27, owner): its fees count as settled here ("Moved to 2027-2028"), and the
 * later session has a "Previous year's due" fee of the same amount. No money changed hands, so it is not a receipt. Never removed.
 */
export interface IFeeMove {
  _id: Types.ObjectId;
  /** Also on the later session's fee (services/dues.ts). */
  key: string;
  to: Types.ObjectId;
  toName: string;
  amount: number;
  /** The fees of this session it settled, oldest first. */
  allocations: { lineId: Types.ObjectId; amount: number }[];
  at: Date;
}

/** Money given back to the family (caution money, an advance). Never deleted; cancelled with a reason. */
export interface IFeeRefund {
  _id: Types.ObjectId;
  paidOn: Date;
  mode: StoredMode;
  reference: string | null;
  amount: number;
  note: string;
  /** The part of it taken from the advance (money given back is taken from the advance first). */
  fromAdvance: number;
  /** The advance moved into this later year's account: no money left the school. */
  movedTo: Types.ObjectId | null;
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
  /**
   * The family's own days for the yearly fee, brought from the session before (2026-12-30, owner): the class's yearly fee is asked on these days,
   * each taking its part by `amount`, so a new class fee still reaches this student. Empty: the class's days (or `custom`).
   */
  planDays: { dueDate: Date; amount: number }[];
  /**
   * What makes this student's fees different (`custom`, `discount`, `planDays`) came by itself from the session `from`, and the school says
   * whether it goes on (services/feeConfirm.service.ts). Until then it stays. Null: nothing came.
   */
  review: IFeeReview | null;
  /** `on`/`of`: a percent of the whole yearly fee, or of what was left of it on the day it was given (services/accountCalc.ts Discount). */
  discount: {
    mode: "percent" | "amount";
    value: number;
    on: "total" | "left";
    of: number | null;
    /** The fees it is on (a concession, 2026-12-27); none: an older discount, on the yearly fee. */
    parts?: { key: string; name: string; value: number; share: number | null }[];
    /** Brought from the student's earlier session (the concession goes on by itself, 2026-12-27, owner). */
    from?: string | null;
    reason: string;
    by: Person;
    at: Date;
  } | null;
  lines: IFeeLine[];
  payments: IFeePayment[];
  refunds: IFeeRefund[];
  /** What this session left unpaid and moved into a later one. */
  moves: IFeeMove[];
  /** Late fines the school let go: the fee whose fine is waived, why, and who (services/fines.ts). */
  waivedFines: { lineId: Types.ObjectId; reason: string; by: Person; at: Date }[];
  /** The bus fee chosen for this student (lines of kind "bus"): so much a month for some months, or once for the year (2026-12-07, owner). */
  bus: { way: "months" | "year"; amount: number; months: string[]; dueDate: Date | null; by: Person; at: Date } | null;
  /** Money paid and on no fee yet, less what was given back of it: used on the next fee by itself (kept here so a list can find it). */
  advance: number;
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
  manual: { type: Boolean },
  addedBy: { type: String, trim: true, maxlength: 120 },
  key: { type: String, maxlength: 80 },
});

const allocationSchema = new Schema<IAllocation>(
  {
    lineId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    off: { type: Number, default: 0, min: 0 },
    fromAdvance: { type: Boolean, default: undefined },
  },
  { _id: false }
);

const clearanceSchema = new Schema<IClearance>(
  { status: { type: String, enum: ["pending", "cleared", "bounced"], required: true }, on: { type: Date, default: null }, by: { type: person, default: null } },
  { _id: false }
);

const paymentSchema = new Schema<IFeePayment>({
  seq: { type: Number, required: true },
  number: { type: String, required: true },
  paidOn: { type: Date, required: true },
  mode: { type: String, enum: STORED_MODES, required: true },
  reference: { type: String, default: null, maxlength: MAX_REFERENCE },
  amount: { type: Number, required: true, min: 0.01 },
  note: { type: String, default: null, maxlength: MAX_NOTE },
  allocations: { type: [allocationSchema], default: [] },
  clearance: { type: clearanceSchema, default: null },
  once: { type: Boolean, default: false },
  source: { type: String, enum: ["entry", "upload", "carried"], default: "entry" },
  key: { type: String, default: null, maxlength: 64 },
  receivedBy: { type: person, required: true },
  createdAt: { type: Date, required: true },
  cancelled: { type: cancel, default: null },
});

const refundSchema = new Schema<IFeeRefund>({
  paidOn: { type: Date, required: true },
  mode: { type: String, enum: STORED_MODES, required: true },
  reference: { type: String, default: null, maxlength: MAX_REFERENCE },
  amount: { type: Number, required: true, min: 0.01 },
  note: { type: String, required: true, maxlength: MAX_NOTE },
  fromAdvance: { type: Number, default: 0, min: 0 },
  movedTo: { type: Schema.Types.ObjectId, default: null },
  by: { type: person, required: true },
  createdAt: { type: Date, required: true },
  cancelled: { type: cancel, default: null },
});

const moveSchema = new Schema<IFeeMove>({
  key: { type: String, required: true, maxlength: 80 },
  to: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
  toName: { type: String, required: true, maxlength: 40 },
  amount: { type: Number, required: true, min: 0.01 },
  allocations: { type: [new Schema({ lineId: { type: Schema.Types.ObjectId, required: true }, amount: { type: Number, required: true, min: 0 } }, { _id: false })], default: [] },
  at: { type: Date, required: true },
});

const accountSchema = new Schema<IFeeAccount>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    type: { type: String, enum: STUDENT_TYPES, required: true, default: "new" },
    custom: { type: Boolean, default: false },
    planDays: { type: [new Schema({ dueDate: { type: Date, required: true }, amount: { type: Number, required: true, min: 0 } }, { _id: false })], default: [] },
    review: {
      type: new Schema(
        { from: { type: String, required: true, maxlength: 40 }, state: { type: String, enum: REVIEW_STATES, required: true }, by: { type: person, default: null }, at: { type: Date, default: null } },
        { _id: false }
      ),
      default: null,
    },
    discount: {
      type: new Schema(
        {
          mode: { type: String, enum: ["percent", "amount"], required: true },
          value: { type: Number, required: true, min: 0.01 },
          on: { type: String, enum: ["total", "left"], default: "total" },
          of: { type: Number, default: null, min: 0 },
          parts: {
            type: [
              new Schema(
                {
                  key: { type: String, required: true, maxlength: 200 },
                  name: { type: String, required: true, maxlength: 200 },
                  value: { type: Number, required: true, min: 0 },
                  share: { type: Number, default: null, min: 0, max: 1 },
                },
                { _id: false }
              ),
            ],
            default: undefined,
          },
          from: { type: String, default: null, maxlength: 40 },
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
    moves: { type: [moveSchema], default: [] },
    advance: { type: Number, default: 0, min: 0 },
    bus: {
      type: new Schema(
        {
          way: { type: String, enum: ["months", "year"], required: true },
          amount: { type: Number, required: true, min: 0 },
          months: { type: [String], default: [] },
          dueDate: { type: Date, default: null },
          by: { type: person, required: true },
          at: { type: Date, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    waivedFines: {
      type: [new Schema({ lineId: { type: Schema.Types.ObjectId, required: true }, reason: { type: String, required: true, maxlength: MAX_NOTE }, by: { type: person, required: true }, at: { type: Date, required: true } }, { _id: false })],
      default: [],
    },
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
// Accounts with advance to bring into the next year.
accountSchema.index({ tenantId: 1, advance: 1 });
// The students whose own fees came into the session, for the school to confirm.
accountSchema.index({ tenantId: 1, academicYearId: 1, "review.state": 1 }, { partialFilterExpression: { "review.state": { $exists: true } }, name: "fees_to_confirm" });
// A student's accounts across the years (earlier dues).
accountSchema.index({ tenantId: 1, studentId: 1 });

export const FeeAccount = model<IFeeAccount>("FeeAccount", accountSchema);
