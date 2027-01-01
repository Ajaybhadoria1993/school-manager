import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_PART_NAME, MAX_TOPIC } from "../constants";

/**
 * One paper of an exam: a subject, on one day, at one time, for so many minutes, for one class or several at once (the same date and time
 * for a group of classes, or the whole school), with an optional topic and marks. `start` is minutes after midnight. A class is never in
 * two papers that overlap on one day, in one exam or across the exams of the year.
 */
export interface IExamPaper {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  examId: Types.ObjectId;
  classIds: Types.ObjectId[];
  subjectId: Types.ObjectId;
  date: Date;
  start: number;
  duration: number;
  /** What the paper is out of; with `parts`, what they add up to (the server writes it), null when every part takes a grade only. */
  maxMarks: number | null;
  /**
   * The lines the paper is split into (2026-12-23, the owner: "written, oral, rhymes ... kuch bhi, sab dynamic"): "Written" out of 80, "Oral" out of 20, "Rhymes"
   * with a grade only (`max` null). Empty (or one line never is): the paper is one box. Marks are entered on these lines and the marksheet takes them as its lines.
   */
  /** `date` (2027-01-01, the owner: "written aaj hai, practical kisi aur din"): the day the line is held on, when it is not the paper's own; null follows the paper. `start` / `duration`:
   * its own time (minutes after midnight, both or neither), else the paper's hours ("usi time mein ya alag se koi time"). */
  parts?: { name: string; max: number | null; date?: Date | null; start?: number | null; duration?: number | null }[];
  /**
   * How the subject is given (2027-01-01, the owner: "kisi subject ko marks par, kisi ko grade par"): true, a grade of the school's scale and nothing else (no marks; its lines, if any, each take a grade; in no
   * total); false, marks. Null: a paper from before, which takes what the school had chosen for every paper (`DocumentSettings.marksEntry`).
   */
  gradeOnly?: boolean | null;
  topic: string | null;
  /**
   * The teacher who enters this paper's marks (2026-12-24, the owner: a "Maths Oral" is no subject of the class, so no subject list names a teacher for it):
   * set on the paper, that teacher sees it in My papers and writes its marks, in the app too. Null: the subject's own teachers of the class, as always.
   */
  teacherId?: Types.ObjectId | null;
  /**
   * A paper is never deleted (2026-12-17, the owner): taking it off makes it inactive, and bringing it back clears this. Its marks, chapters, photos and
   * marks sheets all stay. Every read of papers asks for `LIVE` ones (exams/services/live.ts); a missing field is live too.
   */
  inactiveAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const examPaperSchema = new Schema<IExamPaper>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    examId: { type: Schema.Types.ObjectId, ref: "Exam", required: true },
    classIds: { type: [{ type: Schema.Types.ObjectId, ref: "SchoolClass" }], required: true, validate: (v: unknown[]) => v.length > 0 },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    date: { type: Date, required: true },
    start: { type: Number, required: true, min: 0, max: 1439 },
    duration: { type: Number, required: true, min: 1, max: 1440 },
    maxMarks: { type: Number, default: null, min: 1, max: 1000 },
    parts: {
      type: [new Schema({ name: { type: String, required: true, trim: true, maxlength: MAX_PART_NAME }, max: { type: Number, default: null, min: 1, max: 1000 }, date: { type: Date, default: null }, start: { type: Number, default: null, min: 0, max: 1439 }, duration: { type: Number, default: null, min: 1, max: 1440 } }, { _id: false })],
      default: [],
    },
    gradeOnly: { type: Boolean, default: null },
    topic: { type: String, default: null, trim: true, maxlength: MAX_TOPIC },
    teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", default: null },
    inactiveAt: { type: Date, default: null },
  },
  { timestamps: true }
);

examPaperSchema.plugin(tenantScope);
examPaperSchema.index({ tenantId: 1, examId: 1, date: 1, start: 1 });
// "Which classes are busy on this day": the clash check reads a day of the year at a time.
examPaperSchema.index({ tenantId: 1, academicYearId: 1, date: 1 });

export const ExamPaper = model<IExamPaper>("ExamPaper", examPaperSchema);
