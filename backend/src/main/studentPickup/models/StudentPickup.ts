import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/** One student's release to the named adult, saved as a dated, year-linked register entry. */
export interface IStudentPickup {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  academicYearName: string;
  studentId: Types.ObjectId;
  enrolmentId: Types.ObjectId;
  studentName: string;
  admissionNumber: string;
  classId: Types.ObjectId;
  className: string;
  sectionId: Types.ObjectId | null;
  sectionName: string | null;
  rollNumber: number | null;
  pickupDate: string;
  pickedUpByName: string;
  relation: string;
  /** The child's parent or guardian who came, chosen from the child's own (2026-12-27); null for someone else (a relative, a driver). */
  guardianId: Types.ObjectId | null;
  mobile: string | null;
  note: string | null;
  photo: Buffer | null;
  /** Set instead of `photo` when the picture is in object storage. */
  photoKey: string | null;
  photoContentType: string | null;
  releasedAt: Date;
  releasedBy: Types.ObjectId;
  releasedByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const studentPickupSchema = new Schema<IStudentPickup>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true, immutable: true },
    academicYearName: { type: String, required: true, maxlength: 20 },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true, immutable: true },
    enrolmentId: { type: Schema.Types.ObjectId, ref: "Enrolment", required: true, immutable: true },
    studentName: { type: String, required: true, maxlength: 100 },
    admissionNumber: { type: String, required: true, maxlength: 40 },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true, immutable: true },
    className: { type: String, required: true, maxlength: 40 },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null, immutable: true },
    sectionName: { type: String, default: null, maxlength: 20 },
    rollNumber: { type: Number, default: null },
    pickupDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    pickedUpByName: { type: String, required: true, trim: true, maxlength: 80 },
    relation: { type: String, required: true, trim: true, maxlength: 40 },
    guardianId: { type: Schema.Types.ObjectId, ref: "Guardian", default: null, immutable: true },
    mobile: { type: String, default: null, match: /^[6-9]\d{9}$/ },
    note: { type: String, default: null, trim: true, maxlength: 200 },
    photo: { type: Buffer, default: null, select: false },
    photoKey: { type: String, default: null },
    photoContentType: { type: String, default: null },
    releasedAt: { type: Date, required: true },
    releasedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    releasedByName: { type: String, required: true, maxlength: 100 },
  },
  { timestamps: true }
);

studentPickupSchema.plugin(tenantScope);
// A child can only be released once in the same school day and academic year, even if two staff tap at once.
studentPickupSchema.index({ tenantId: 1, academicYearId: 1, studentId: 1, pickupDate: 1 }, { unique: true, name: "one_student_pickup_per_day" });
studentPickupSchema.index({ tenantId: 1, academicYearId: 1, pickupDate: 1, releasedAt: -1 });
studentPickupSchema.index({ tenantId: 1, academicYearId: 1, pickupDate: 1, classId: 1, sectionId: 1 });
studentPickupSchema.index({ tenantId: 1, pickupDate: 1, releasedAt: -1 });
// A child's own pickups, newest first (the parent app's Pickup page).
studentPickupSchema.index({ tenantId: 1, studentId: 1, releasedAt: -1 });

export const StudentPickup = model<IStudentPickup>("StudentPickup", studentPickupSchema);
