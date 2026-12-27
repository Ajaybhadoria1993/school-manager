import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const TEACHER_MARKS = ["present", "absent", "leave"] as const;
export type TeacherMark = (typeof TEACHER_MARKS)[number];
/** What the school can put on a day, and what a line of its history can say: the marks, and Half day (2026-12-18: a Present day, left early). */
export const SCHOOL_MARKS = [...TEACHER_MARKS, "half_day"] as const;
export type SchoolMark = (typeof SCHOOL_MARKS)[number];
export const MAX_NOTE = 300;
/** How many of the school's marks of one day can be undone, one after another. */
export const MAX_UNDO = 10;

/**
 * A day as it was just before one of the school's marks (2026-12-26, the owner: "galti s kisi ko click kr diya to undo"): Undo puts it back.
 * `none`: there was no mark at all (Undo takes the day off the books again).
 */
export interface DaySnapshot {
  none: boolean;
  mark: TeacherMark | null;
  halfDay: boolean;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  lateByMinutes: number | null;
  source: "self" | "school" | null;
  note: string | null;
  leftReason: string | null;
}

export const daySnapshotSchema = new Schema<DaySnapshot>(
  {
    none: { type: Boolean, default: false },
    mark: { type: String, enum: [...TEACHER_MARKS, null], default: null },
    halfDay: { type: Boolean, default: false },
    checkedInAt: { type: Date, default: null },
    checkedOutAt: { type: Date, default: null },
    lateByMinutes: { type: Number, default: null },
    source: { type: String, enum: ["self", "school", null], default: null },
    note: { type: String, default: null, maxlength: MAX_NOTE },
    leftReason: { type: String, default: null, maxlength: MAX_NOTE },
  },
  { _id: false }
);

type Snapshotted = { mark: TeacherMark; halfDay?: boolean; checkedInAt: Date | null; checkedOutAt: Date | null; lateByMinutes: number | null; source: "self" | "school"; note: string | null; leftReason?: string | null };

/** The day as it is now, to keep before the school marks it again. */
export function snapshotOf(record: Snapshotted | null | undefined): DaySnapshot {
  if (!record) return { none: true, mark: null, halfDay: false, checkedInAt: null, checkedOutAt: null, lateByMinutes: null, source: null, note: null, leftReason: null };
  return {
    none: false,
    mark: record.mark,
    halfDay: !!record.halfDay,
    checkedInAt: record.checkedInAt ?? null,
    checkedOutAt: record.checkedOutAt ?? null,
    lateByMinutes: record.lateByMinutes ?? null,
    source: record.source,
    note: record.note ?? null,
    leftReason: record.leftReason ?? null,
  };
}

/**
 * A teacher's mark for one day (2026-11-06). Usually the teacher marked themselves present in the app, at this moment. The school may also
 * mark or correct the day (a teacher forgot, the phone was dead, the teacher has no login, a teacher is on leave): Present with a time,
 * Absent, or Leave, with a note. A day with no record is worked out (`TeacherAttendanceService`): absent once school has ended, so nothing
 * has to run at the end of the day. `log` is the history of the day as it happened (who marked what, when, why), so the school can look back.
 */
export interface ITeacherAttendance {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  teacherId: Types.ObjectId;
  /** The day, as midnight UTC of the Indian calendar day. */
  date: Date;
  /** What the day is: Present (they came), Absent (the school says they did not), Leave. */
  mark: TeacherMark;
  /** The very moment a teacher came (Present only); null for Absent and Leave. */
  checkedInAt: Date | null;
  /** When they left (the last scan of the school's QR that day); null when they did not say. */
  checkedOutAt: Date | null;
  /** Minutes after the school's start time when they came (0: in time); null when not Present, or the school's start time is not known. */
  lateByMinutes: number | null;
  /** Who made the day's mark: the teacher themselves, or the school. */
  source: "self" | "school";
  /** They came, and were there for half the day only (2026-12-18): they said so themselves, or the school did. */
  halfDay?: boolean;
  /** Why they left before school ended. */
  leftReason?: string | null;
  /** The school's latest note (why a day was marked so). */
  note: string | null;
  log: { at: Date; action: "checked_in" | "checked_out" | "marked_by_school"; status: SchoolMark; by: { name: string; role: string }; note: string | null }[];
  /** The day before each of the school's marks, the latest last (Undo, 2026-12-26). */
  undo?: DaySnapshot[];
  createdAt: Date;
  updatedAt: Date;
}

const teacherAttendanceSchema = new Schema<ITeacherAttendance>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", required: true },
    date: { type: Date, required: true },
    mark: { type: String, enum: TEACHER_MARKS, default: "present", required: true },
    checkedInAt: { type: Date, default: null },
    checkedOutAt: { type: Date, default: null },
    lateByMinutes: { type: Number, default: null, min: 0 },
    source: { type: String, enum: ["self", "school"], default: "self", required: true },
    halfDay: { type: Boolean, default: false },
    leftReason: { type: String, default: null, maxlength: MAX_NOTE },
    note: { type: String, default: null, maxlength: MAX_NOTE },
    log: {
      type: [
        new Schema(
          {
            at: { type: Date, required: true },
            action: { type: String, enum: ["checked_in", "checked_out", "marked_by_school"], required: true },
            status: { type: String, enum: SCHOOL_MARKS, default: "present" },
            by: { type: new Schema({ name: String, role: String }, { _id: false }), required: true },
            note: { type: String, default: null, maxlength: MAX_NOTE },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    undo: { type: [daySnapshotSchema], default: [] },
  },
  { timestamps: true }
);

teacherAttendanceSchema.plugin(tenantScope);
// One mark per teacher per day: a second tap is the same mark.
teacherAttendanceSchema.index({ tenantId: 1, teacherId: 1, date: 1 }, { unique: true, name: "one_mark_per_teacher_and_day" });
// The school's sheet reads a range of days.
teacherAttendanceSchema.index({ tenantId: 1, date: 1 });

export const TeacherAttendance = model<ITeacherAttendance>("TeacherAttendance", teacherAttendanceSchema);
