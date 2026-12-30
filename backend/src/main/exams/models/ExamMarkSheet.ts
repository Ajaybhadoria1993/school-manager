import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { markLogSchema, type IMarkLog } from "./markLog";

/**
 * How many times one class's (section's) marks sheet of a paper was saved, and by whom (2026-12-06, the owner's rule): a teacher enters the marks
 * once and may change them once; after that the sheet is locked for teachers (the school can still correct it). `saves` counts every save,
 * `createdAt` is when the marks were first entered, `updatedAt` when they were last saved. A sheet with marks but no row here (entered before the
 * rule) counts as saved once.
 */
export interface IExamMarkSheet {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  paperId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  saves: number;
  firstBy: { name: string; role: string };
  lastBy: { name: string; role: string };
  /** Each child's first entry and every change after it, with who and when (2026-12-29). Missing: before that day. */
  markLog?: IMarkLog[];
  createdAt: Date;
  updatedAt: Date;
}

const actor = new Schema({ name: String, role: String }, { _id: false });

const examMarkSheetSchema = new Schema<IExamMarkSheet>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    paperId: { type: Schema.Types.ObjectId, ref: "ExamPaper", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    saves: { type: Number, default: 0, min: 0 },
    firstBy: { type: actor, required: true },
    lastBy: { type: actor, required: true },
    markLog: { type: [markLogSchema], default: [] },
  },
  { timestamps: true }
);

examMarkSheetSchema.plugin(tenantScope);
examMarkSheetSchema.index({ tenantId: 1, paperId: 1, classId: 1, sectionId: 1 }, { unique: true, name: "one_marks_sheet_record_per_paper_and_class" });

export const ExamMarkSheet = model<IExamMarkSheet>("ExamMarkSheet", examMarkSheetSchema);
