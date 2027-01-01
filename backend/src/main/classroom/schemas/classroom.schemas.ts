import { listedOnce } from "../../../utils/listedOnce";
import { z } from "zod";
import { MAX_CHAPTER_NAME, MAX_CHAPTERS, MAX_SAVED_CHAPTER_NAME } from "../models/ClassWork";
import { MAX_TARGET_CHAPTERS, MAX_TARGETS, TARGET_WHEN } from "../models/SubjectTarget";
import { ATTENDANCE_STATUSES, MAX_PERIODS, MAX_REASON } from "../models/AttendanceDay";
import { CALENDAR_KINDS } from "../models/CalendarEvent";
import { MAX_FEEDBACK } from "../models/StudentFeedback";

/** The request shapes of the daily flow of parents and teachers (docs/parent-teacher-flow.md). */

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export const idParamSchema = z.object({ id: objectId });

/** A calendar day as "2026-11-08" (a real day, not "2026-02-31"). */
export const dayText = (what: string) =>
  z
    .string({ required_error: `Enter the ${what}`, invalid_type_error: `Enter the ${what}` })
    .refine((v) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
      const parsed = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
    }, `Write the ${what} as a real day, YYYY-MM-DD`);

/** Left out stays left out (a change that does not mention it keeps it); an empty one, or null, clears it. */
const optionalNote = z
  .string()
  .trim()
  .max(300, "The note is up to 300 letters")
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v ? v : null));

const title = z.string({ required_error: "Enter the name" }).trim().min(1, "Enter the name").max(80, "The name is up to 80 letters").regex(/^[^<>]*$/, "The name cannot contain < or >");
/** A day of the school's calendar is of this century: 1900 or 2999 is a typing mistake that would hang in the year's list for good. */
const calendarDay = (what: string) => dayText(what).refine((v) => v >= "2000-01-01" && v <= "2100-12-31", "The day must be between the years 2000 and 2100");
const kind = z.enum(CALENDAR_KINDS, { errorMap: () => ({ message: "Choose Holiday or Event" }) });

const lastDayAfterFirst = (v: { startDate?: string; endDate?: string | null }, ctx: z.RefinementCtx) => {
  if (v.startDate && v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "The last day cannot be before the first day" });
};

export const createEventSchema = z
  .object({ title, kind, startDate: calendarDay("first day"), endDate: calendarDay("last day").nullable().optional(), note: optionalNote })
  .superRefine(lastDayAfterFirst);
export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z
  .object({ title: title.optional(), kind: kind.optional(), startDate: calendarDay("first day").optional(), endDate: calendarDay("last day").optional(), note: optionalNote })
  .superRefine(lastDayAfterFirst);
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const calendarQuerySchema = z.object({ from: dayText("first day").optional(), to: dayText("last day").optional() });
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;

/** A standard holiday by its key ("2026-11-08-diwali"); a key the list does not know is answered in words (404), not refused here. */
export const standardKeyParamSchema = z.object({ key: z.string().trim().min(1).max(100) });
export const setStandardShownSchema = z.object({ shown: z.boolean({ required_error: "Say whether it is on the calendar", invalid_type_error: "Say whether it is on the calendar" }) });
export type SetStandardShownInput = z.infer<typeof setStandardShownSchema>;

// ---- Leave -------------------------------------------------------------------------------------------------------------------------
const MAX_LEAVE_DAYS = 31;
/** The most letters a search box on a sheet takes (the frontend's boxes stop at 60 too). */
const MAX_SEARCH = 60;
const leaveFields = z.object({
  fromDate: dayText("first day"),
  toDate: dayText("last day").nullable().optional(),
  reason: z.string({ required_error: "Write why the child will not come" }).trim().min(1, "Write why the child will not come").max(300, "The reason is up to 300 letters"),
});
function checkLeaveDays(v: { fromDate: string; toDate?: string | null }, ctx: z.RefinementCtx) {
  if (!v.toDate) return;
  if (v.toDate < v.fromDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: "The last day cannot be before the first day" });
  else if ((Date.parse(v.toDate) - Date.parse(v.fromDate)) / 86_400_000 + 1 > MAX_LEAVE_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: `A leave is up to ${MAX_LEAVE_DAYS} days` });
}
export const applyLeaveSchema = leaveFields.superRefine(checkLeaveDays);
export type ApplyLeaveInput = z.infer<typeof applyLeaveSchema>;

/** A leave the class teacher or the school writes down for a child. */
export const recordLeaveSchema = leaveFields.extend({ studentId: objectId }).superRefine(checkLeaveDays);
export type RecordLeaveInput = z.infer<typeof recordLeaveSchema>;

export const studentIdParamSchema = z.object({ studentId: objectId });

/** A note about a child (docs/feedback.md): words, trimmed, not endless. */
const feedbackText = z.string({ required_error: "Write the feedback" }).trim().min(1, "Write the feedback").max(MAX_FEEDBACK, `Keep it within ${MAX_FEEDBACK} letters`);
export const addFeedbackSchema = z.object({
  studentId: objectId,
  text: feedbackText,
  /** The school's note may also go to some of the child's subject teachers (2026-12-30): their teacher ids. A teacher's own note sends none. */
  alsoTeachers: z.array(objectId).max(30, "Choose up to 30 teachers").optional(),
});
/** An answer under a note (2026-12-30). */
export const feedbackReplySchema = z.object({
  text: z.string({ required_error: "Write the reply" }).trim().min(1, "Write the reply").max(MAX_FEEDBACK, `Keep it within ${MAX_FEEDBACK} letters`),
});
export type AddFeedbackInput = z.infer<typeof addFeedbackSchema>;
/** The school's list of all feedback: a page of `limit` notes older than the one at `before` (its time) and `beforeId` (its id). */
export const feedbackInboxQuerySchema = z
  .object({
    before: z.string().datetime({ message: "Invalid time" }).optional(),
    /** The id of the last note read: with `before` it is the cursor, so notes of the same millisecond are not skipped. */
    beforeId: objectId.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    /** Only the notes about the children of this class (2026-12-30). */
    classId: objectId.optional(),
    /** Who wrote them: "school", or a teacher's id. */
    by: z.union([z.literal("school"), objectId]).optional(),
  })
  .refine((v) => !v.beforeId || !!v.before, { message: "Give the time with the id", path: ["before"] });
export type FeedbackInboxQuery = z.infer<typeof feedbackInboxQuerySchema>;
export const feedbackQuerySchema = z.object({ studentId: objectId });
export type FeedbackQuery = z.infer<typeof feedbackQuerySchema>;

export const decideLeaveSchema = z.object({
  status: z.enum(["approved", "declined"], { errorMap: () => ({ message: "Approve or decline" }) }),
  note: optionalNote,
});
export type DecideLeaveInput = z.infer<typeof decideLeaveSchema>;

/** `new`: not answered, and its last day has not passed; `late`: not answered, and it has (2026-12-30); `pending`: both of them. */
export const leaveQuerySchema = z.object({ status: z.enum(["pending", "new", "late", "all"]).optional() });
export type LeaveQuery = z.infer<typeof leaveQuerySchema>;

export const childLeaveParamsSchema = z.object({ id: objectId, leaveId: objectId });

// ---- Attendance ----------------------------------------------------------------------------------------------------------------------
const sectionOrNone = z.union([objectId, z.literal("none")]);
/** My class: one of my classes (my own first when none is named). */
export const myClassQuerySchema = z.object({ classId: objectId.optional(), sectionId: sectionOrNone.optional().default("none") });
export type MyClassQuery = z.infer<typeof myClassQuerySchema>;
/** The search on a teacher's home: part of a student's name or admission number, or a roll number. */
export const myClassSearchSchema = z.object({ search: z.string({ required_error: "Enter what to look for" }).trim().min(1, "Enter what to look for").max(60, "Up to 60 letters") });
export type MyClassSearch = z.infer<typeof myClassSearchSchema>;

export const attendanceQuerySchema = z.object({
  classId: objectId,
  sectionId: sectionOrNone.optional().default("none"),
  date: dayText("day"),
  // The words typed in the school's search box (2026-11-22): the sheet then lists only the children whose name, admission number or roll number holds them.
  search: z.string().trim().max(MAX_SEARCH, `The search is up to ${MAX_SEARCH} letters`).optional(),
});
export type AttendanceQuery = z.infer<typeof attendanceQuerySchema>;

export const saveAttendanceSchema = z.object({
  classId: objectId,
  sectionId: objectId.nullable().optional(),
  date: dayText("day"),
  marks: z
    .array(
      z.object({
        studentId: objectId,
        status: z.enum(ATTENDANCE_STATUSES, { errorMap: () => ({ message: "Present, absent, late, half day or leave" }) }),
        // Half day: how many periods the child was there.
        periods: z
          .number({ invalid_type_error: "Say how many periods the child was there" })
          .int("Periods are whole numbers")
          .min(1, "Say how many periods the child was there")
          .max(MAX_PERIODS, `At most ${MAX_PERIODS} periods`)
          .nullable()
          .optional(),
        // Why the child was absent or late (optional); empty is none.
        reason: z
          .string({ invalid_type_error: "The reason must be text" })
          .trim()
          .max(MAX_REASON, `The reason is up to ${MAX_REASON} letters`)
          .nullable()
          .optional()
          .transform((v) => (v ? v : null)),
      })
      .superRefine((v, ctx) => {
        if (v.status === "half_day" && !v.periods) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["periods"], message: "Say how many periods the child was there" });
      })
    )
    .max(500, "Too many children")
    .superRefine(listedOnce),
});
export type SaveAttendanceInput = z.infer<typeof saveAttendanceSchema>;

/** The class's attendance of one day, to see or to change whom it is handed to (2026-12-18). */
export const attendanceAccessQuerySchema = z.object({ classId: objectId, sectionId: sectionOrNone.optional().default("none"), date: dayText("day") });
export type AttendanceAccessQuery = z.infer<typeof attendanceAccessQuerySchema>;

/** `teacherId` null takes it back. `toDate`: the last day, when it is for more than one. */
export const attendanceAccessSchema = z.object({
  classId: objectId,
  sectionId: objectId.nullable().default(null),
  date: dayText("day"),
  toDate: dayText("last day").optional(),
  teacherId: objectId.nullable(),
});
export type AttendanceAccessInput = z.infer<typeof attendanceAccessSchema>;

/** The school marks one child on one day (a cell of the register): there or not there, nothing else. */
export const markStudentSchema = z.object({
  studentId: objectId,
  date: dayText("day"),
  status: z.enum(["present", "absent"], { errorMap: () => ({ message: "Present or absent" }) }),
});
export type MarkStudentInput = z.infer<typeof markStudentSchema>;

export const childAttendanceQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Write the month as YYYY-MM").optional() });
export type ChildAttendanceQuery = z.infer<typeof childAttendanceQuerySchema>;

// ---- Diary and tests -----------------------------------------------------------------------------------------------------------------
export const unitQuerySchema = z.object({ classId: objectId, sectionId: sectionOrNone.optional().default("none") });
export type UnitQuery = z.infer<typeof unitQuerySchema>;
/** The days without school from today: of one class, or of the whole school. */
export const daysOffQuerySchema = z.object({ classId: objectId.optional(), /** "test": for a class test's form, which also leaves out the event days and the days the class writes a full exam (2026-12-18). */ for: z.enum(["test"]).optional() });
export type DaysOffQuery = z.infer<typeof daysOffQuerySchema>;
export const unitDayQuerySchema = unitQuerySchema.extend({ date: dayText("day") });
export type UnitDayQuery = z.infer<typeof unitDayQuerySchema>;
/** A class over some days (a teacher’s look at its register): at most a year, the first day not after the last. */
export const unitRangeQuerySchema = unitQuerySchema.extend({ from: dayText("first day"), to: dayText("last day") }).superRefine((v, ctx) => {
  const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days < 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "The last day cannot be before the first day" });
  else if (days > 366) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "Choose a year or less" });
});
export type UnitRangeQuery = z.infer<typeof unitRangeQuerySchema>;

/** One day's class work: what a teacher teaches (`mine`), their own class (`class`) or the whole school (`school`). */
export const dayDiaryQuerySchema = z.object({ view: z.enum(["mine", "class", "school"]), date: dayText("day") });
export type DayDiaryQuery = z.infer<typeof dayDiaryQuerySchema>;

const text500 = (what: string) => z.string().trim().max(500, `${what} is up to 500 letters`).optional().default("");
export const saveDiarySchema = z
  .object({
    classId: objectId,
    sectionId: objectId.nullable().optional(),
    date: dayText("day"),
    subjectId: objectId,
    taught: text500("What was taught"),
    homework: text500("The homework"),
    // The chapter taught: left out, the day keeps the one it has; null takes it away.
    chapterId: objectId.nullable().optional(),
    // Whether that chapter is finished now; left out, it stays as it is.
    chapterDone: z.boolean().optional(),
    // Photos saved before that are to be taken off (the new ones come as files). Whether the day is left with nothing is the service's check.
    removeFileIds: z.array(objectId).max(6).optional().default([]),
  });
export type SaveDiaryInput = z.infer<typeof saveDiarySchema>;

export const saveSyllabusSchema = z.object({
  classId: objectId,
  sectionId: objectId.nullable().optional(),
  subjectId: objectId,
  chapters: z
    .array(
      z.object({
        id: objectId.optional(),
        name: z.string({ required_error: "Write the chapter's name" }).trim().min(1, "Write the chapter's name").max(MAX_SAVED_CHAPTER_NAME, `A chapter's name is up to ${MAX_CHAPTER_NAME} letters`),
        done: z.boolean().optional(),
        // The day it is to be finished by: left out, the chapter keeps its own; null takes it away.
        plannedOn: dayText("planned day").nullable().optional(),
      })
    )
    .max(MAX_CHAPTERS, `A subject has up to ${MAX_CHAPTERS} chapters`)
    .refine((list) => new Set(list.flatMap((c) => c.id ?? [])).size === list.filter((c) => c.id).length, "A chapter is written once"),
});
export type SaveSyllabusInput = z.infer<typeof saveSyllabusSchema>;

/** The class subject a list of chapters is wanted for (copying). */
export const syllabusSourcesQuerySchema = unitQuerySchema.extend({ subjectId: objectId });
export type SyllabusSourcesQuery = z.infer<typeof syllabusSourcesQuerySchema>;

// ---- The daily class work reminder ----------------------------------------------------------------------------------------------------
/** Noon to 9 PM: a reminder is about a school day that is over, and nobody is rung at night. */
export const REMINDER_HOURS = { from: "12:00", to: "21:00" };
export const reminderSchema = z.object({
  enabled: z.boolean({ required_error: "Say whether teachers are reminded" }),
  time: z
    .string({ required_error: "Choose the time" })
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose the time")
    .refine((t) => t >= REMINDER_HOURS.from && t <= REMINDER_HOURS.to, "Choose a time from 12 PM to 9 PM"),
});
export type ReminderInput = z.infer<typeof reminderSchema>;
/** One teacher asked by hand for the diary of one day (Teacher Daily Report > Remind). */
export const remindTeacherSchema = z.object({ teacherId: objectId, date: dayText("day") });
export type RemindTeacherInput = z.infer<typeof remindTeacherSchema>;

// ---- Teaching progress ---------------------------------------------------------------------------------------------------------------
/** Up to a year of days at a time. */
const MAX_PROGRESS_DAYS = 366;
const progressShape = z.object({
  from: dayText("first day"),
  to: dayText("last day"),
  classId: objectId.optional(),
  sectionId: sectionOrNone.optional(),
  subjectId: objectId.optional(),
  teacherId: objectId.optional(),
});
const checkDays = (v: { from: string; to: string }, ctx: z.RefinementCtx) => {
  if (v.from > v.to) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "The last day is not before the first" });
  else if ((Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 >= MAX_PROGRESS_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "Choose up to a year of days" });
};
export const progressQuerySchema = progressShape.superRefine(checkDays);
export type ProgressQuery = z.infer<typeof progressQuerySchema>;
export const progressLogQuerySchema = progressShape
  .extend({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) })
  .superRefine(checkDays);
export type ProgressLogQuery = z.infer<typeof progressLogQuerySchema>;

export const addTestSchema = z.object({
  classId: objectId,
  sectionId: objectId.nullable().optional(),
  subjectId: objectId,
  date: dayText("test day"),
  topic: z.string({ required_error: "Write the topic" }).trim().min(1, "Write the topic").max(200, "The topic is up to 200 letters"),
  maxMarks: z.number({ required_error: "Enter the marks it is out of", invalid_type_error: "Enter the marks it is out of" }).int("Whole marks").min(1, "1 to 1000").max(1000, "1 to 1000"),
});
export type AddTestInput = z.infer<typeof addTestSchema>;

/** What of a test can be changed: its day, its topic and what it is out of (the class and the subject stay: that is another test). */
export const updateTestSchema = addTestSchema
  .pick({ date: true, topic: true, maxMarks: true })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
export type UpdateTestInput = z.infer<typeof updateTestSchema>;

export const saveMarksSchema = z.object({
  marks: z
    .array(z.object({ studentId: objectId, marks: z.number().min(0, "Marks cannot be below 0").nullable(), absent: z.boolean().optional().default(false) }))
    .max(500, "Too many children")
    .superRefine(listedOnce),
});
export type SaveMarksInput = z.infer<typeof saveMarksSchema>;

export const childDiaryQuerySchema = z.object({ date: dayText("day").optional() });
export const childDiaryFileParamsSchema = z.object({ id: objectId, fileId: objectId });

// ---- Subject targets (docs/teaching-progress.md > Targets) -----------------------------------------------------------------------------
const chapterNo = (missing: string) =>
  z.number({ required_error: missing, invalid_type_error: missing }).int("A whole number").min(1, `1 to ${MAX_TARGET_CHAPTERS}`).max(MAX_TARGET_CHAPTERS, `1 to ${MAX_TARGET_CHAPTERS}`);
/**
 * The whole list of one subject's targets: a line with an id is one saved before, one without is new. A line says its first and last chapter
 * (and their names, if wanted), or only how many (`chapters`: a target of before 2026-12-30, an older app).
 */
export const saveTargetsSchema = z.object({
  classId: objectId,
  sectionId: objectId.nullable().optional(),
  subjectId: objectId,
  lines: z
    .array(
      z
        .object({
          id: objectId.optional(),
          chapters: chapterNo("Enter how many chapters").optional(),
          from: chapterNo("Enter the first chapter").optional(),
          to: chapterNo("Enter the last chapter").optional(),
          names: z.array(z.string().trim().max(MAX_CHAPTER_NAME, `Up to ${MAX_CHAPTER_NAME} letters`)).max(MAX_TARGET_CHAPTERS).optional(),
          by: dayText("target date"),
          when: z.enum(TARGET_WHEN, { errorMap: () => ({ message: "Choose when" }) }),
        })
        .superRefine((l, ctx) => {
          const wrong = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
          if (l.from === undefined && l.to === undefined) {
            if (l.chapters === undefined) wrong("from", "Enter the first chapter");
            else if (l.names?.some(Boolean)) wrong("names", "Enter the first and the last chapter");
          } else if (l.from === undefined) wrong("from", "Enter the first chapter");
          else if (l.to === undefined) wrong("to", "Enter the last chapter");
          else if (l.to < l.from) wrong("to", "The last chapter cannot be before the first");
          else if ((l.names?.length ?? 0) > l.to - l.from + 1) wrong("names", "More names than chapters");
        })
    )
    .max(MAX_TARGETS, `Up to ${MAX_TARGETS} targets`),
});
export type SaveTargetsInput = z.infer<typeof saveTargetsSchema>;
/** The targets the caller may see, of one class when it is named. */
export const targetsQuerySchema = z.object({ classId: objectId.optional(), sectionId: sectionOrNone.optional() });
export type TargetsQuery = z.infer<typeof targetsQuerySchema>;
