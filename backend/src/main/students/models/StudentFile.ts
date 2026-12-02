import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * One admission document of a student (birth certificate, TC...), as the school received it: at most one file of each kind a student
 * (`key`: a kind of the school's list, see constants STUDENT_DOCUMENTS). Year-free: a child's papers do not change with the session.
 */
export interface IStudentFile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  studentId: Types.ObjectId;
  key: string;
  fileName: string;
  contentType: string;
  /** In bytes. */
  size: number;
  data: Buffer;
  uploadedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const studentFileSchema = new Schema<IStudentFile>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    key: { type: String, required: true, maxlength: 40 },
    fileName: { type: String, required: true, maxlength: 140 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

studentFileSchema.plugin(tenantScope);
studentFileSchema.index({ tenantId: 1, studentId: 1, key: 1 }, { unique: true, name: "one_file_per_student_document" });

export const StudentFile = model<IStudentFile>("StudentFile", studentFileSchema);
