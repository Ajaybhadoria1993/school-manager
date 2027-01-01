import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { EXAM_SCOPES, EXAM_TYPES, MAX_EXAM_NAME, MAX_NOTE, MAX_REPORT_BEFORE, MIN_REPORT_BEFORE, type ExamScope, type ExamType } from "../constants";

/**
 * An exam or a test of one academic year (Test & Exam, Manage school): Half-Yearly, Annual, Unit test, Monthly test, Class test. It has
 * the days it runs (`endDate` is the last day, the first day for a one-day test), and for a full exam the hours the school keeps while it
 * is on (minutes after midnight, both or neither). What each class writes on which day is its `ExamPaper`s.
 */
export interface IExam {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  name: string;
  /** Lower-cased, single-spaced name: two exams of one year cannot have the same name. */
  nameKey: string;
  type: ExamType;
  startDate: Date;
  endDate: Date;
  schoolStart: number | null;
  schoolEnd: number | null;
  /**
   * Whom it is for (2026-11-26): the whole school (an exam made before had no scope: the whole school), the classes of `departmentIds`, or
   * `classIds`. Its papers are only for those classes.
   */
  scope?: ExamScope;
  departmentIds?: Types.ObjectId[];
  classIds?: Types.ObjectId[];
  /** When its classes write (2027-01-01), minutes after midnight and how long: one time for all; null or missing: not set. */
  timing?: { start: number; duration: number } | null;
  /** The classes that have a time of their own. */
  classTimings?: { classId: Types.ObjectId; start: number; duration: number }[];
  note: string | null;
  /** Minutes before a paper the children (and the teacher on duty) come; null or missing: the exam says none. */
  reportBefore?: number | null;
  /** The per cent of it that counts in the final result of the year, on the marksheet; 0: it is not on the marksheet. Missing: 100. */
  counts?: number;
  /** When the school made it inactive (an exam is never deleted); null or missing: it is active. */
  inactiveAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const time = { start: { type: Number, required: true, min: 0, max: 1439 }, duration: { type: Number, required: true, min: 1, max: 1440 } };

const examSchema = new Schema<IExam>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    name: { type: String, required: true, trim: true, maxlength: MAX_EXAM_NAME },
    nameKey: { type: String, required: true },
    type: { type: String, enum: EXAM_TYPES, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    schoolStart: { type: Number, default: null, min: 0, max: 1439 },
    schoolEnd: { type: Number, default: null, min: 1, max: 1440 },
    scope: { type: String, enum: EXAM_SCOPES, default: "school" },
    departmentIds: { type: [{ type: Schema.Types.ObjectId, ref: "Department" }], default: [] },
    classIds: { type: [{ type: Schema.Types.ObjectId, ref: "SchoolClass" }], default: [] },
    timing: { type: new Schema(time, { _id: false }), default: null },
    classTimings: { type: [new Schema({ classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true }, ...time }, { _id: false })], default: [] },
    note: { type: String, default: null, trim: true, maxlength: MAX_NOTE },
    reportBefore: { type: Number, default: null, min: MIN_REPORT_BEFORE, max: MAX_REPORT_BEFORE },
    counts: { type: Number, default: 100, min: 0, max: 100 },
    inactiveAt: { type: Date, default: null },
  },
  { timestamps: true }
);

examSchema.plugin(tenantScope);
examSchema.index({ tenantId: 1, academicYearId: 1, nameKey: 1 }, { unique: true, name: "one_exam_per_name_and_year" });
examSchema.index({ tenantId: 1, academicYearId: 1, startDate: 1 });

export const Exam = model<IExam>("Exam", examSchema);
