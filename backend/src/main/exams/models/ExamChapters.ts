import { Schema, model, type Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const MAX_EXAM_CHAPTERS = 500;

/**
 * `ExamChapters` (2026-12-09, the owner): the chapters that come in one paper of an exam for one class, written by the teacher who teaches
 * that subject there ("English, Class 5: Ch 1 to 4"). What the teacher sends waits for the school admin (a request of kind `exam_chapters`):
 * once accepted it is the paper's chapters and shows in the exam timetable everywhere; the teacher cannot take it off. A change is sent the
 * same way: accepted, it replaces the old; declined, the old stays. docs/exams.md > Chapters of a paper.
 */
interface Version {
  text: string;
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
  /** What the admin accepted (or wrote): shown in the timetable. */
  approved: Version | null;
  /** What waits for the admin, with its request. */
  pending: (Version & { requestId: Types.ObjectId }) | null;
  /** The last change the admin declined (the old chapters stayed). */
  declined: { text: string; note: string | null; at: Date } | null;
  createdAt: Date;
  updatedAt: Date;
}

const by = new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true } }, { _id: false });
const version = { text: { type: String, required: true, maxlength: MAX_EXAM_CHAPTERS }, by: { type: by, required: true }, at: { type: Date, required: true } };

const examChaptersSchema = new Schema<IExamChapters>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    paperId: { type: Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    approved: { type: new Schema(version, { _id: false }), default: null },
    pending: { type: new Schema({ ...version, requestId: { type: Schema.Types.ObjectId, ref: "ChangeRequest", required: true } }, { _id: false }), default: null },
    declined: { type: new Schema({ text: { type: String, required: true }, note: { type: String, default: null }, at: { type: Date, required: true } }, { _id: false }), default: null },
  },
  { timestamps: true }
);
examChaptersSchema.plugin(tenantScope);
examChaptersSchema.index({ tenantId: 1, paperId: 1, classId: 1 }, { unique: true, name: "one_chapters_per_paper_class" });

export const ExamChapters = model<IExamChapters>("ExamChapters", examChaptersSchema);
