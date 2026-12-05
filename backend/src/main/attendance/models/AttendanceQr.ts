import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * The code a school prints at its gate (2026-12-05): its teachers and staff scan it with the app to say they came, and again when they leave.
 * `tenantId` is the school's own record; a school with branches has one for each branch (`branchKey`, "main" for the first or only one), and the
 * mediums of a branch share it, as they share the gate. Making a new one ends the old one.
 */
export interface IAttendanceQr {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchKey: string;
  /** What the QR picture says. Long and random: nobody can make up a school's code. */
  code: string;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceQrSchema = new Schema<IAttendanceQr>(
  {
    branchKey: { type: String, required: true, default: "main" },
    code: { type: String, required: true },
  },
  { timestamps: true }
);

attendanceQrSchema.plugin(tenantScope);
attendanceQrSchema.index({ tenantId: 1, branchKey: 1 }, { unique: true, name: "one_qr_per_school_and_branch" });

export const AttendanceQr = model<IAttendanceQr>("AttendanceQr", attendanceQrSchema);
