import { Schema, model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const MAX_EXAM_CHAPTERS = 500;
export const MAX_CHAPTER_FILES = 3;
/** How many times a teacher may change what they sent (2026-12-10, the owner: "2 baar aur edit kar paye"). */
export const MAX_CHAPTER_CHANGES = 2;

/**
 * `ExamChapters` (2026-12-09, the owner): the chapters that come in one paper of an exam for one class, written by the teacher who teaches
 * that subject there ("English, Class 5: Ch 1 to 4"). They are the paper's, and show in the exam timetable everywhere, as soon as they are
 * saved (2026-12-10: no request to the school admin any more); the teacher cannot take them off and may change them twice. Photos of the
 * syllabus go with the words, or alone (`ExamChapterFile`). docs/exams.md > Chapters of a paper.
 */
interface Version {
  /** "" when only photos were saved. */
  text: string;
  files: Types.ObjectId[];
  by: { userId: Types.ObjectId; name: string };
  at: Date;
}

export interface IExamChapters {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  paperId: Types.ObjectId;
  classId: Types.ObjectId;
  subjectId: Types.ObjectId;
  /** The chapters as saved: shown in the timetable. */
  approved: Version | null;
  /** How many times teachers have saved them. Missing on chapters made before it was counted. */
  sends?: number;
  /** When saved chapters were last saved again; missing while they are as first written. */
  changedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const by = new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true } }, { _id: false });
const version = { text: { type: String, default: "", maxlength: MAX_EXAM_CHAPTERS }, files: { type: [{ type: Schema.Types.ObjectId, ref: "ExamChapterFile" }], default: [] }, by: { type: by, required: true }, at: { type: Date, required: true } };

const examChaptersSchema = new Schema<IExamChapters>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    paperId: { type: Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    approved: { type: new Schema(version, { _id: false }), default: null },
    sends: { type: Number },
    changedAt: { type: Date },
  },
  { timestamps: true }
);
examChaptersSchema.plugin(tenantScope);
examChaptersSchema.index({ tenantId: 1, paperId: 1, classId: 1 }, { unique: true, name: "one_chapters_per_paper_class" });

export const ExamChapters = model<IExamChapters>("ExamChapters", examChaptersSchema);
