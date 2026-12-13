import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { MAX_LESSONS_PER_CELL, MAX_ROOM, TIMETABLE_STYLES, TIMETABLE_WEEKS, type TimetableStyle } from "../constants";

/**
 * What is taught in one period: a subject, its teacher (only when it is not the teacher the class's subject list names) and a room (a
 * lab, the ground), if the lesson needs one.
 */
export interface ILesson {
  subjectId: Types.ObjectId;
  /** Null: the teacher named in the class's subject list (the Allotment). Set: this lesson has another teacher. */
  teacherId: Types.ObjectId | null;
  room: string | null;
}

/** One period of one day. Only periods with a lesson are stored. */
export interface ICell {
  day: number;
  /** 1 = the first period of that day's timing. */
  period: number;
  /** One lesson, or the lessons of a choice taught side by side (see Allotment.group). */
  lessons: ILesson[];
}

/**
 * The weekly timetable of one class or section in one academic year. `sectionId` is null for a class that has no sections. A
 * timetable is a draft until it is published; after that a change is live at once (who changed it and when is kept).
 * `week` (2026-12-06): 1 is the class's timetable (the one that was always there); a document with week 2, 3 or 4 is that week's own
 * timetable, which exists only once someone changed that week. A week with none follows week 1. Whether the class is published, its style
 * and who published it are the week 1 document's; the other weeks' documents only hold lessons.
 */
export interface ITimetable {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  classId: Types.ObjectId;
  sectionId: Types.ObjectId | null;
  week: number;
  cells: ICell[];
  style: TimetableStyle;
  status: "draft" | "published";
  publishedAt: Date | null;
  publishedBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const lessonSchema = new Schema<ILesson>(
  {
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: "Teacher", default: null },
    room: { type: String, default: null, trim: true, maxlength: MAX_ROOM },
  },
  { _id: false }
);

const cellSchema = new Schema<ICell>(
  {
    day: { type: Number, required: true, min: 1, max: 7 },
    period: { type: Number, required: true, min: 1 },
    lessons: { type: [lessonSchema], required: true, validate: (lessons: unknown[]) => lessons.length >= 1 && lessons.length <= MAX_LESSONS_PER_CELL },
  },
  { _id: false }
);

const timetableSchema = new Schema<ITimetable>(
  {
    academicYearId: { type: Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    classId: { type: Schema.Types.ObjectId, ref: "SchoolClass", required: true },
    sectionId: { type: Schema.Types.ObjectId, ref: "Section", default: null },
    week: { type: Number, enum: TIMETABLE_WEEKS, default: 1 },
    cells: { type: [cellSchema], default: [] },
    style: { type: String, enum: TIMETABLE_STYLES, default: "subjects" },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    publishedAt: { type: Date, default: null },
    publishedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// Adds `tenantId` and refuses any query that does not filter by it (see tenantScope.ts).
timetableSchema.plugin(tenantScope);
// One timetable per class or section per year (a null section is a value like any other, so a class without sections has one too).
timetableSchema.index({ tenantId: 1, academicYearId: 1, classId: 1, sectionId: 1, week: 1 }, { unique: true, name: "one_timetable_per_unit_week" });
timetableSchema.index({ tenantId: 1, academicYearId: 1 });

export const Timetable = model<ITimetable>("Timetable", timetableSchema);

/**
 * The filter for a class's own (Week 1) document: every document that is not the own timetable of Week 2, 3 or 4. A document made before
 * weeks existed has no `week` at all, so this matches it too (no migration is needed). Use it wherever a class's timetable is found by class
 * and section.
 */
export const BASE_WEEK = { $nin: [2, 3, 4] };
