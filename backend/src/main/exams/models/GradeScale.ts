import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * What one person means by each grade (2026-12-20, the owner: "teacher bataye ki wo kitne number se kitne tak ka grade manta hai"): per cent ranges for
 * A to D, with or without +. Written once and used until changed; a change counts only for grades given after it.
 */
export interface IGradeRange {
  name: string;
  from: number;
  to: number;
}

export interface IGradeScale {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  grades: IGradeRange[];
}

const range = new Schema({ name: { type: String, required: true }, from: { type: Number, required: true, min: 0, max: 100 }, to: { type: Number, required: true, min: 0, max: 100 } }, { _id: false });
const gradeScaleSchema = new Schema<IGradeScale>({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, grades: { type: [range], default: [] } }, { timestamps: true });

gradeScaleSchema.plugin(tenantScope);
gradeScaleSchema.index({ tenantId: 1, userId: 1 }, { unique: true, name: "one_grade_scale_per_person" });

export const GradeScale = model<IGradeScale>("GradeScale", gradeScaleSchema);
