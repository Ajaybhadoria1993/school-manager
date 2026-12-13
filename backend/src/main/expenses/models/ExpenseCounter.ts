import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** The last voucher number of a school's session (EXP/2026-2027/0001). */
export interface IExpenseCounter {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
}

const counterSchema = new Schema<IExpenseCounter>({
  academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
  seq: { type: Number, default: 0 },
});
counterSchema.plugin(tenantScope);
counterSchema.index({ tenantId: 1, academicYearId: 1 }, { unique: true });

export const ExpenseCounter = model<IExpenseCounter>("ExpenseCounter", counterSchema);
