import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { EXPENSE_HEADS, EXPENSE_MODES, MAX_NOTE, MAX_REFERENCE, MAX_TITLE, type ExpenseHead, type ExpenseMode } from "../constants";

export interface IPerson {
  userId: Types.ObjectId;
  name: string;
}

/**
 * One payment the school made (docs/accounts.md > Expenses): what it was for, to whom, how much and how it was paid. It belongs to a session, is
 * numbered per school and session (EXP/2026-2027/0001), and is never deleted: a wrong one is cancelled with a reason and stays crossed out.
 */
export interface IExpense {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
  number: string;
  /** The day the money was paid, midnight UTC. */
  date: Date;
  head: ExpenseHead;
  title: string;
  vendorId: Types.ObjectId | null;
  /** The vendor's name as it was then (the vendor may be renamed later). */
  vendorName: string | null;
  amount: number;
  mode: ExpenseMode;
  reference: string | null;
  billNumber: string | null;
  note: string | null;
  createdBy: IPerson;
  cancelled: { at: Date; by: IPerson; reason: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

const personSchema = new Schema<IPerson>({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const expenseSchema = new Schema<IExpense>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    seq: { type: Number, required: true, min: 1, immutable: true },
    number: { type: String, required: true, immutable: true },
    date: { type: Date, required: true },
    head: { type: String, enum: EXPENSE_HEADS, required: true },
    title: { type: String, required: true, trim: true, maxlength: MAX_TITLE },
    vendorId: { type: Schema.Types.ObjectId, ref: "Vendor", default: null },
    vendorName: { type: String, default: null },
    amount: { type: Number, required: true, min: 0.01 },
    mode: { type: String, enum: EXPENSE_MODES, required: true },
    reference: { type: String, trim: true, maxlength: MAX_REFERENCE, default: null },
    billNumber: { type: String, trim: true, maxlength: MAX_REFERENCE, default: null },
    note: { type: String, trim: true, maxlength: MAX_NOTE, default: null },
    createdBy: { type: personSchema, required: true },
    cancelled: {
      type: new Schema({ at: { type: Date, required: true }, by: { type: personSchema, required: true }, reason: { type: String, required: true, maxlength: MAX_NOTE } }, { _id: false }),
      default: null,
    },
  },
  { timestamps: true }
);
expenseSchema.plugin(tenantScope);
expenseSchema.index({ tenantId: 1, academicYearId: 1, seq: 1 }, { unique: true });
expenseSchema.index({ tenantId: 1, academicYearId: 1, date: -1 });
expenseSchema.index({ tenantId: 1, vendorId: 1 });

export const Expense = model<IExpense>("Expense", expenseSchema);
