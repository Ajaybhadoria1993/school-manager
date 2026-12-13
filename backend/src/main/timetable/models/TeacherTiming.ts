import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * When the teachers of one department come and leave, where that is not the school's time (2026-12-04: Pre-Primary teachers leave early, some
 * stay later). A department with no record keeps the school's time. Like the bell it lasts across years.
 */
export interface ITeacherTiming {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  departmentId: Types.ObjectId;
  /** 1 = Monday ... 7 = Sunday; on the other days these teachers keep the school's time. */
  days: number[];
  /** Minutes after midnight. */
  start: number;
  end: number;
  createdAt: Date;
  updatedAt: Date;
}

const teacherTimingSchema = new Schema<ITeacherTiming>(
  {
    departmentId: { type: Schema.Types.ObjectId, ref: "Department", required: true },
    days: { type: [Number], required: true },
    start: { type: Number, required: true, min: 0, max: 1439 },
    end: { type: Number, required: true, min: 1, max: 1439 },
  },
  { timestamps: true }
);

// Adds `tenantId` and refuses any query that does not filter by it (see tenantScope.ts).
teacherTimingSchema.plugin(tenantScope);
teacherTimingSchema.index({ tenantId: 1, departmentId: 1 }, { unique: true });

export const TeacherTiming = model<ITeacherTiming>("TeacherTiming", teacherTimingSchema);
