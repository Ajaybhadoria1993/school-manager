import { Schema, model, type Types } from "mongoose";
import { MAX_CHAPTER_NAME } from "./ClassWork";
import { tenantScope } from "../../tenants/plugins/tenantScope";

/**
 * `SubjectTarget` (2026-12-08, the owner): the subject teacher writes how far the course of a subject will go and by when, in plain lines:
 * "Chapter 1 to 5, by 30 Sep, Before month end" (from which chapter to which, with their names if the teacher likes: 2026-12-30). The class teacher sees the targets of their class, the school sees all. Not tied to the exam
 * timetable: the "When" is just words the teacher picks. One per subject of a class (or section) in a year. Its
 * teacher adds, changes and takes off lines any time: no lock and no request (2026-12-29, the owner).
 * docs/teaching-progress.md > Targets.
 */
export const TARGET_WHEN = ["before_month_end", "month_end", "before_quarterly_exam", "before_half_yearly_exam", "before_annual_exam"] as const;
export type TargetWhen = (typeof TARGET_WHEN)[number];
export const MAX_TARGETS = 24;
export const MAX_TARGET_CHAPTERS = 60;

export interface ITargetLine {
  _id: Types.ObjectId;
  /** How many chapters will be finished. */
  chapters: number;
  /** The first and the last chapter, both or neither (a target written before 2026-12-30 says only how many). */
  from?: number;
  to?: number;
  /** The chapters' names in order from `from`, "" for one not named; empty when none is. */
  names?: string[];
  /** The target date. */
  by: Date;
  when: TargetWhen;
}

export interface ISubjectTarget {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  subjectId: Types.ObjectId;
  lines: ITargetLine[];
  setBy: { userId: Types.ObjectId; name: string };
  createdAt: Date;
  updatedAt: Date;
}

const subjectTargetSchema = new Schema<ISubjectTarget>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    lines: {
      type: [
        new Schema({
          chapters: { type: Number, required: true, min: 1, max: MAX_TARGET_CHAPTERS },
          from: { type: Number, min: 1, max: MAX_TARGET_CHAPTERS },
          to: { type: Number, min: 1, max: MAX_TARGET_CHAPTERS },
          names: { type: [{ type: String, trim: true, maxlength: MAX_CHAPTER_NAME }], default: [] },
          by: { type: Date, required: true },
          when: { type: String, enum: TARGET_WHEN, required: true },
        }),
      ],
      default: [],
    },
    setBy: { type: new Schema({ userId: { type: Schema.Types.ObjectId, ref: "User", required: true }, name: { type: String, required: true } }, { _id: false }), required: true },
  },
  { timestamps: true }
);
subjectTargetSchema.plugin(tenantScope);
subjectTargetSchema.index({ tenantId: 1, academicYearId: 1, classId: 1, sectionId: 1, subjectId: 1 }, { unique: true, name: "one_target_per_unit_subject_year" });

export const SubjectTarget = model<ISubjectTarget>("SubjectTarget", subjectTargetSchema);
