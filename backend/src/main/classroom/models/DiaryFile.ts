import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const DIARY_PARTS = ["taught", "homework"] as const;
export type DiaryPart = (typeof DIARY_PARTS)[number];

/**
 * A picture (or PDF) of one half of a day's diary: the class work or the homework. It belongs to the same class, section, day and subject
 * as the DiaryEntry it was saved with.
 */
export interface IDiaryFile {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  date: Date;
  subjectId: Types.ObjectId;
  part: DiaryPart;
  fileName: string;
  contentType: string;
  /** In bytes. */
  size: number;
  data: Buffer;
  createdAt: Date;
  updatedAt: Date;
}

const diaryFileSchema = new Schema<IDiaryFile>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    date: { type: Date, required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    part: { type: String, enum: DIARY_PARTS, required: true },
    fileName: { type: String, required: true, maxlength: 140 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);
diaryFileSchema.plugin(tenantScope);
diaryFileSchema.index({ tenantId: 1, classId: 1, sectionId: 1, date: 1, subjectId: 1 });

export const DiaryFile = model<IDiaryFile>("DiaryFile", diaryFileSchema);
