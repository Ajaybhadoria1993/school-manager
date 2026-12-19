import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

/**
 * A teacher's resume (docs/profiles.md), one per teacher record. Kept apart from the record, which is read all the time, and never served at
 * a public address. Only a PDF or Word file checked by its first bytes is stored (see ResumeService).
 */
export interface ITeacherResume {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  teacherId: Types.ObjectId;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  contentType: string;
  fileName: string;
  size: number;
  createdAt: Date;
  updatedAt: Date;
}

const teacherResumeSchema = new Schema<ITeacherResume>(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", required: true, immutable: true },
    ...storedFileFields,
    contentType: { type: String, required: true },
    fileName: { type: String, required: true, maxlength: 160 },
    size: { type: Number, required: true },
  },
  { timestamps: true }
);

teacherResumeSchema.plugin(tenantScope);
teacherResumeSchema.index({ tenantId: 1, teacherId: 1 }, { unique: true, name: "one_resume_per_teacher" });

export const TeacherResume = model<ITeacherResume>("TeacherResume", teacherResumeSchema);
