import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** The last receipt number given out in a session: each school counts its own, from 1 every year. */
export interface IFeeCounter {
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  seq: number;
}

const counterSchema = new Schema<IFeeCounter>({
  academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
  seq: { type: Number, required: true, default: 0 },
});

counterSchema.plugin(tenantScope);
counterSchema.index({ tenantId: 1, academicYearId: 1 }, { unique: true, name: "one_receipt_counter_per_year" });

export const FeeCounter = model<IFeeCounter>("FeeCounter", counterSchema);
