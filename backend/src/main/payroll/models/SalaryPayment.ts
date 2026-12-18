import { model, Schema, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { PAY_MODES, PERSON_TYPES, type PayMode, type PersonType } from "../constants";

/**
 * A month's salary given to one person (docs/accounts.md > Giving salary), without a slip: slips are paused. Never deleted: a wrong one is undone
 * within 24 hours (`active` false) and stays with who undid it. A month may be given in parts (2026-12-17): each part is its own record.
 */
export interface ISalaryPayment {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
  number: string;
  /** "2026-12": the month the salary is for. */
  month: string;
  personType: PersonType;
  personId: Types.ObjectId;
  userId: Types.ObjectId | null;
  name: string;
  post: string;
  employeeCode: string | null;
  amount: number;
  /** 0 for the month's first payment, 1 for the next part: with it in the index, two taps at the same moment keep one. */
  part: number;
  /** The month's salary that the parts count towards; null when nothing more is to be paid (given whole, or closed with less). */
  of: number | null;
  paidOn: Date;
  mode: PayMode;
  reference: string | null;
  by: { userId: Types.ObjectId; name: string };
  /** When it was written down: the 24 hours to undo it run from here. */
  at: Date;
  /** The ones given together by Pay all share this; null for one given by itself. */
  batch: Types.ObjectId | null;
  active: boolean;
  undone: { at: Date; by: { userId: Types.ObjectId; name: string } } | null;
}

const person = new Schema({ userId: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } }, { _id: false });

const schema = new Schema<ISalaryPayment>({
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
  amount: { type: Number, required: true, min: 0.01, immutable: true },
  part: { type: Number, default: 0, min: 0, immutable: true },
  of: { type: Number, default: null, immutable: true },
  paidOn: { type: Date, required: true },
  mode: { type: String, enum: PAY_MODES, required: true },
  reference: { type: String, default: null },
  by: { type: person, required: true },
  at: { type: Date, required: true, immutable: true },
  batch: { type: Schema.Types.ObjectId, default: null },
  active: { type: Boolean, required: true, default: true },
  undone: { type: new Schema({ at: { type: Date, required: true }, by: { type: person, required: true } }, { _id: false }), default: null },
});
schema.plugin(tenantScope);
// The server's `syncIndexes` at start drops the older index, which let a month be paid only once.
schema.index({ tenantId: 1, month: 1, personType: 1, personId: 1, part: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_salary_part_per_person_and_month" });
schema.index({ tenantId: 1, paidOn: 1 });
schema.index({ tenantId: 1, batch: 1 });

export const SalaryPayment = model<ISalaryPayment>("SalaryPayment", schema);
