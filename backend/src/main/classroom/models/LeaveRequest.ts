import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const LEAVE_STATUSES = ["pending", "approved", "declined", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

/**
 * A parent's leave application for their child (docs/parent-teacher-flow.md, phase 2). The child's class and section when it was sent are
 * kept (with the session it was sent in), so it reaches that class's class teacher; who sent it ("Ravi Verma (Father)") and who answered it are kept as words, as they were.
 * The class teacher or the school may also write one down for a family that told them (2026-12-03, `bySchool`): approved at once, with no guardian.
 */
export interface ILeaveRequest {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** The parent who asked; null for one the school wrote down. */
  guardianId: Types.ObjectId | null;
  bySchool: boolean;
  /** The session running when it was sent (null only if none was: then it has no class either). */
  academicYearId: Types.ObjectId | null;
  classId: Types.ObjectId | null;
  sectionId: Types.ObjectId | null;
  label: string;
  fromDate: Date;
  toDate: Date;
  reason: string;
  appliedBy: string;
  status: LeaveStatus;
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: Date | null;
  /** Who took it back ("Ravi Verma (Father)", or the school's own person for one the school wrote down) and when. Missing on one taken back before 2027-01-02. */
  cancelledBy?: string | null;
  cancelledAt?: Date | null;
  /** When whoever answers it was reminded that it is still waiting (once; LeaveReminderJob). */
  remindedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const leaveRequestSchema = new Schema<ILeaveRequest>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    guardianId: {
      type: Schema.Types.ObjectId,
      ref: "Guardian",
      default: null,
      required: function (this: { bySchool?: boolean }) {
        return !this.bySchool;
      },
    },
    bySchool: { type: Boolean, default: false },
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", default: null },
    classId: { type: Schema.Types.ObjectId, default: null },
    sectionId: { type: Schema.Types.ObjectId, default: null },
    label: { type: String, default: "" },
    fromDate: { type: Date, required: true },
    toDate: { type: Date, required: true },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    appliedBy: { type: String, required: true },
    status: { type: String, enum: LEAVE_STATUSES, default: "pending" },
    note: { type: String, default: null, maxlength: 300 },
    decidedBy: { type: new Schema({ name: String, role: String }, { _id: false }), default: null },
    decidedAt: { type: Date, default: null },
    cancelledBy: { type: String, default: null },
    cancelledAt: { type: Date, default: null },
    remindedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

leaveRequestSchema.plugin(tenantScope);
leaveRequestSchema.index({ tenantId: 1, studentId: 1, createdAt: -1 });
leaveRequestSchema.index({ tenantId: 1, classId: 1, sectionId: 1, status: 1 });

export const LeaveRequest = model<ILeaveRequest>("LeaveRequest", leaveRequestSchema);
