import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** The last salary slip number of a school's session (SAL/2026-2027/0001). */
export interface IPayrollCounter {
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
}

const counterSchema = new Schema<IPayrollCounter>({
  academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
  seq: { type: Number, default: 0 },
});
counterSchema.plugin(tenantScope);
counterSchema.index({ tenantId: 1, academicYearId: 1 }, { unique: true });

export const PayrollCounter = model<IPayrollCounter>("PayrollCounter", counterSchema);
