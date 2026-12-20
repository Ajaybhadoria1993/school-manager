import { Schema, model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { storedFileFields } from "../../storage/storedFiles";

/**
 * A photo (or PDF) of the syllabus of one paper for one class (2026-12-10, the owner: "photo bhi click krne ka option do"). The class's chapters
 * (`ExamChapters`) name the files that are theirs; a file they no longer name is removed.
 */
export interface IExamChapterFile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  paperId: Types.ObjectId;
  classId: Types.ObjectId;
  fileName: string;
  contentType: string;
  /** In bytes. */
  size: number;
  /** The bytes, or null when they are in object storage under storageKey. */
  data: Buffer | null;
  storageKey: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const examChapterFileSchema = new Schema<IExamChapterFile>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    paperId: { type: Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    fileName: { type: String, required: true, maxlength: 140 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    ...storedFileFields,
  },
  { timestamps: true }
);
examChapterFileSchema.plugin(tenantScope);
examChapterFileSchema.index({ tenantId: 1, paperId: 1, classId: 1 });

export const ExamChapterFile = model<IExamChapterFile>("ExamChapterFile", examChapterFileSchema);
