import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const ATTENDANCE_METHODS = ["button", "qr"] as const;
export type AttendanceMethod = (typeof ATTENDANCE_METHODS)[number];

/**
 * The code a school prints at its gate (2026-12-05): its teachers and staff scan it with the app to say they came, and again when they leave.
 * `tenantId` is the school's own record; a school with branches has one for each branch (`branchKey`, "main" for the first or only one), and the
 * mediums of a branch share it, as they share the gate. A new one in its place ends the old one, so the school only asks for it: it is
 * made when the super admin approves (2026-12-20), and until then the old one works.
 */
export interface IAttendanceQr {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  branchKey: string;
  /** What the QR picture says. Long and random: nobody can make up a school's code. Null while the school has only chosen how it marks. */
  code: string | null;
  /**
   * How its teachers and staff say they came (2026-12-08): the "I am present" button, or a scan of this QR (the button is then refused, and
   * the other way round). `scanOut`: with the QR, a later scan is leaving; off, a later scan only says they are already in.
   */
  method: AttendanceMethod;
  scanOut: boolean;
  /** When the school asked for a new QR, and who did; null when nothing waits for the super admin. */
  newCodeAskedAt: Date | null;
  newCodeAskedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceQrSchema = new Schema<IAttendanceQr>(
  {
    branchKey: { type: String, required: true, default: "main" },
    code: { type: String, default: null },
    method: { type: String, enum: ATTENDANCE_METHODS, default: "button" },
    scanOut: { type: Boolean, default: true },
    newCodeAskedAt: { type: Date, default: null },
    newCodeAskedBy: { type: String, default: null },
  },
  { timestamps: true }
);

attendanceQrSchema.plugin(tenantScope);
attendanceQrSchema.index({ tenantId: 1, branchKey: 1 }, { unique: true, name: "one_qr_per_school_and_branch" });

export const AttendanceQr = model<IAttendanceQr>("AttendanceQr", attendanceQrSchema);
