import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * One child's result in one paper of an exam (2026-11-06): the marks they got, or that they were absent. A paper is written by whole
 * classes, but marks are entered class by class (section by section), so the row also keeps the class and section the child was in when
 * it was entered: a class that is deleted takes its rows with it, and a child who moves to another class keeps their results. A child with
 * no row has no result yet. Exactly one of `marks` and `absent` says something: an absent child has no marks.
 */
export interface IMarkPart {
  name: string;
  /** What the line is out of; null: it takes a grade only and is not counted. */
  max: number | null;
  marks: number | null;
  grade: string | null;
}

export interface IExamMark {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  paperId: Types.ObjectId;
  studentId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  marks: number | null;
  absent: boolean;
  /** The grade the teacher gave instead of a number (2026-12-20); `marks` then holds the number it counts as. Null or missing: a number was given. */
  grade?: string | null;
  /** The subject's lines from the school's marksheet template ("Written", "Oral"), when marks were given line by line; `marks` is their sum. */
  parts?: IMarkPart[];
  /** What this class's sheet is out of, when its teacher wrote something other than the paper's own (2026-12-04); null follows the paper. */
  outOf: number | null;
  /** Who wrote it last; `userId` (since 2026-12-29) may change it for 15 minutes after `createdAt` (docs/requests.md). */
  enteredBy: { userId?: Types.ObjectId | null; name: string; role: string };
  createdAt: Date;
  updatedAt: Date;
}

const markPart = new Schema(
  { name: { type: String, default: "" }, max: { type: Number, default: null }, marks: { type: Number, default: null, min: 0 }, grade: { type: String, default: null } },
  { _id: false }
);

const examMarkSchema = new Schema<IExamMark>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    paperId: { type: Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    studentId: { type: Schema.Types.ObjectId, ref: "Student", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    marks: { type: Number, default: null, min: 0 },
    absent: { type: Boolean, default: false },
    grade: { type: String, default: null },
    parts: { type: [markPart], default: [] },
    outOf: { type: Number, default: null, min: 1, max: 1000 },
    enteredBy: { type: new Schema({ userId: { type: Schema.Types.ObjectId, default: null }, name: String, role: String }, { _id: false }), required: true },
  },
  { timestamps: true }
);

examMarkSchema.plugin(tenantScope);
// A child has one result per paper.
examMarkSchema.index({ tenantId: 1, paperId: 1, studentId: 1 }, { unique: true, name: "one_result_per_paper_and_child" });
// "This child's results this year" (the parent's page) and "this class's results in this paper" (the marks sheet).
examMarkSchema.index({ tenantId: 1, studentId: 1, academicYearId: 1 });
examMarkSchema.index({ tenantId: 1, paperId: 1, classId: 1, sectionId: 1 });

export const ExamMark = model<IExamMark>("ExamMark", examMarkSchema);
