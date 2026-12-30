import { z } from "zod";
import { isRealDay } from "../../../utils/calendarDay";
import { DAY_NAMES, MAX_LABEL, MAX_LESSONS_PER_CELL, MAX_PERIODS, MAX_PROGRAM_NAME, MAX_SPECIAL_NOTE, MAX_ROOM, MAX_SCHEDULE_NAME, MAX_SPECIAL_DAYS, MAX_SPECIAL_TITLE, SCHEDULE_SCOPES, SLOT_KINDS, TIMETABLE_STYLES, MIN_PERIOD_MINUTES, MAX_PERIOD_MINUTES } from "../constants";
import { MAX_PERIODS_PER_WEEK } from "../../subjects/constants";
import { slotProblems } from "../services/scheduleRules";
import { clockToMinutes } from "../time";
import { idParamSchema, label, objectId } from "../../subjects/schemas/subjects.schemas";
import { alsoLeave } from "../../staff/schemas/staff.schemas";

export { idParamSchema, objectId };

export const TIME_MESSAGE = "Enter a time like 8:30 AM";

/** "08:30" -> 510. */
const clock = z
  .string({ required_error: TIME_MESSAGE, invalid_type_error: TIME_MESSAGE })
  .trim()
  .transform((value, ctx) => {
    const minutes = clockToMinutes(value);
    if (minutes === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: TIME_MESSAGE });
      return z.NEVER;
    }
    return minutes;
  });

const slotLabel = z
  .string()
  .trim()
  .max(MAX_LABEL, `Keep the name under ${MAX_LABEL} characters`)
  .regex(/^[^<>]*$/, "The name cannot contain < or >")
  .transform((value) => value.replace(/\s+/g, " "))
  .default("");

export const slotSchema = z
  .object({
    kind: z.enum(SLOT_KINDS, { errorMap: () => ({ message: "Choose period, lunch or break" }) }),
    label: slotLabel,
    start: clock,
    end: clock,
    /** A period cut short by a lunch or a break: the minutes it is meant to have. */
    fullMinutes: z.number().int().min(MIN_PERIOD_MINUTES, "A period is too short").max(MAX_PERIOD_MINUTES, "A period is too long").optional(),
  })
  // A lunch and a break are always called something.
  .transform((slot) => ({ ...slot, label: slot.label || (slot.kind === "lunch" ? "Lunch" : slot.kind === "break" ? "Break" : "") }));

export const DAYS_MESSAGE = "Choose the days this timing runs on";
const days = z
  .array(z.number({ invalid_type_error: DAYS_MESSAGE }).int().min(1, DAYS_MESSAGE).max(7, DAYS_MESSAGE))
  .min(1, DAYS_MESSAGE)
  .refine((value) => new Set(value).size === value.length, "Choose each day once")
  .transform((value) => [...value].sort((a, b) => a - b));

const fields = {
  name: label("name of the timing", MAX_SCHEDULE_NAME),
  days,
  scope: z.enum(SCHEDULE_SCOPES, { errorMap: () => ({ message: "Choose which classes it is for" }) }),
  classIds: z.array(objectId).max(60).transform((ids) => [...new Set(ids)]),
  slots: z.array(slotSchema).max(60, "Too many rows"),
};

/** "Only these classes" needs classes; "all" has none; "all but none" is "all". */
const normaliseScope = <T extends { scope: "all" | "only" | "except"; classIds: string[] }>(value: T): T => ({
  ...value,
  scope: value.scope === "except" && value.classIds.length === 0 ? "all" : value.scope,
  classIds: value.scope === "all" ? [] : value.classIds,
});

export const createScheduleSchema = z
  .object({ name: fields.name, days: fields.days, scope: fields.scope.default("all"), classIds: fields.classIds.default([]), slots: fields.slots })
  .refine((value) => value.scope !== "only" || value.classIds.length > 0, { message: "Choose the classes it is for", path: ["classIds"] })
  .transform(normaliseScope);
export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;

export const updateScheduleSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to change" })
  .refine((value) => value.scope !== "only" || (value.classIds?.length ?? 0) > 0, { message: "Choose the classes it is for", path: ["classIds"] });
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;

/**
 * The whole week of the school in one save (`PUT /timetable/school-day`): the rows of each day that has school. A day that is not sent is
 * a holiday. The server makes one timing of the days whose rows are the same.
 */
const DAY_MESSAGE = "Choose a day from Monday to Sunday";
export const MAX_SHIFT_MINUTES = 720;
export const schoolDaySchema = z
  .object({
    /** A department's own week; left out (or null) for the whole school. */
    departmentId: objectId.nullable().optional(),
    days: z
      .array(
        z.object({
          day: z.number({ required_error: DAY_MESSAGE, invalid_type_error: DAY_MESSAGE }).int(DAY_MESSAGE).min(1, DAY_MESSAGE).max(7, DAY_MESSAGE),
          slots: fields.slots,
        })
      )
      .min(1, "Keep at least one day with school")
      .max(7, "A week has seven days")
      .refine((value) => new Set(value.map((d) => d.day)).size === value.length, "Choose each day once"),
    /**
     * The winter shift (2026-11-17), whole school only: move every other timing of the school (each class's and department's own, and any made
     * for some classes) by this many minutes in the same save, so that when school starts later they start later too. Whole minutes, up to twelve hours either way.
     */
    shiftOthers: z
      .number({ invalid_type_error: "Enter the minutes to move the timings by" })
      .int("Enter whole minutes")
      .min(-MAX_SHIFT_MINUTES, "Move the timings by twelve hours at most")
      .max(MAX_SHIFT_MINUTES, "Move the timings by twelve hours at most")
      .optional(),
    /**
     * Which of the other timings the shift moves, by id (2026-11-22: a tick beside each on the School timings page; an unticked one stays where it
     * is). Every other timing when missing; an id that is not another timing of the school moves nothing.
     */
    shiftOnly: z.array(objectId).max(60, "Too many timings").optional(),
    /**
     * Whole school only (2026-12-19, "follows the school's times"): the days other timings (a ticked class's or department's) are to have, each
     * with its rows, saved and checked for clashes together with the school's week. Days with other rows become a timing of their own; a timing
     * sent with no day is taken away. An id that is not another timing of the school changes nothing.
     */
    retimed: z
      .array(
        z.object({
          id: objectId,
          days: z
            .array(z.object({ day: z.number().int().min(1, DAY_MESSAGE).max(7, DAY_MESSAGE), slots: fields.slots }))
            .max(7, "A week has seven days")
            .refine((value) => new Set(value.map((d) => d.day)).size === value.length, "Choose each day once"),
        })
      )
      .max(60, "Too many timings")
      .optional(),
    /**
     * A lesson in a period no class will have after this save (fewer periods, 2026-12-25) is refused with SCHEDULE_IN_USE and the list of them,
     * unless the head agrees to take them out (`true`, after an "Are you sure?" on School timings): then they are taken out of the timetable.
     */
    removeLessons: z.boolean().optional(),
  })
  .refine((value) => !value.shiftOthers || !value.departmentId,{ message: "Only the whole school's save can move the other timings", path: ["shiftOthers"] })
  .refine((value) => !value.retimed?.length || !value.departmentId, { message: "Only the whole school's save can change the other timings", path: ["retimed"] });
export type SchoolDayInput = z.infer<typeof schoolDaySchema>;

/** When a department's teachers come and leave, on the days chosen (2026-12-04). */
export const teacherTimingSchema = z
  .object({
    start: clock,
    end: clock,
    days: z
      .array(z.number().int().min(1, "Choose a day from Monday to Sunday").max(7, "Choose a day from Monday to Sunday"), { required_error: "Choose at least one day", invalid_type_error: "Choose at least one day" })
      .min(1, "Choose at least one day")
      .transform((value) => [...new Set(value)].sort((a, b) => a - b)),
    /** Kept though a lesson of a teacher is outside these hours (2026-12-25: the box "Change it anyway"). */
    anyway: z.boolean().optional(),
  })
  .refine((value) => value.end > value.start, { message: "The leaving time must be after the coming time", path: ["end"] });
export type TeacherTimingInput = z.infer<typeof teacherTimingSchema>;

/**
 * A class's own days in one save (`PUT /timetable/class-day`): the rows of each day that is its own (a different number of periods, a
 * holiday sent with no rows); every other day follows the school's (or the department's) timing. No days: the class follows it every day.
 * `removeLessons` agrees to take the lessons out of the periods the class will no longer have; without it they are refused.
 */
export const classDaySchema = z.object({
  classId: objectId,
  days: z
    .array(
      z.object({
        day: z.number({ required_error: DAY_MESSAGE, invalid_type_error: DAY_MESSAGE }).int(DAY_MESSAGE).min(1, DAY_MESSAGE).max(7, DAY_MESSAGE),
        slots: fields.slots,
      })
    )
    .max(7, "A week has seven days")
    .refine((value) => new Set(value.map((d) => d.day)).size === value.length, "Choose each day once"),
  removeLessons: z.boolean().default(false),
});
export type ClassDayInput = z.infer<typeof classDaySchema>;

// ---- A class's weekly timetable ------------------------------------------------------------------------------------------------

const room = z
  .string()
  .trim()
  .max(MAX_ROOM, `Keep the room under ${MAX_ROOM} characters`)
  .regex(/^[^<>]*$/, "The room cannot contain < or >")
  .transform((value) => value.replace(/\s+/g, " ") || null);

export const lessonSchema = z.object({
  subjectId: objectId,
  teacherId: objectId.nullable().default(null),
  room: room.nullable().default(null),
});

export const cellSchema = z.object({
  day: z.number().int().min(1, "Choose a day from 1 to 7").max(7, "Choose a day from 1 to 7"),
  period: z.number().int().min(1, "The first period is 1").max(MAX_PERIODS, `A day has up to ${MAX_PERIODS} periods`),
  lessons: z.array(lessonSchema).min(1, "Choose the subject of the period").max(MAX_LESSONS_PER_CELL, `A period holds up to ${MAX_LESSONS_PER_CELL} subjects`),
});
export type CellInput = z.infer<typeof cellSchema>;

/** The unit a request is about: a section, or a class that has none (`sectionId` null). */
const unit = { classId: objectId, sectionId: objectId.nullable().default(null) };

/** Which of the timetable's weeks a request is about (2026-12-06): 1 to 4, Week 1 when it is left out. */
const week = z.coerce.number({ invalid_type_error: "Choose a week from 1 to 4" }).int("Choose a week from 1 to 4").min(1, "Choose a week from 1 to 4").max(4, "Choose a week from 1 to 4");

/** `GET /timetable/grid`: the unit and the week. */
export const gridQuerySchema = z.object({
  classId: objectId,
  sectionId: z.union([objectId, z.literal("none")]).default("none"),
  week: week.default(1),
});
export type GridQuery = z.infer<typeof gridQuerySchema>;

/**
 * `DELETE /timetable/grid/week`: a week goes back to following Week 1. `keep=clashes` (2026-12-25, the owner: "baaki sab Week 1 jaisa, clash
 * wala period waise hi"): the periods where Week 1's lessons would put a teacher in two places keep what this week has there; the rest is Week 1's.
 * `keep=teachers` (2026-12-25, the owner: "Esha ko yahan rakho"): the week is all Week 1's, and the other classes' lessons that would have those
 * teachers then are taken out (those periods are left empty).
 */
export const weekResetQuerySchema = gridQuerySchema.extend({ keep: z.enum(["clashes", "teachers"]).optional() });
export type WeekResetQuery = z.infer<typeof weekResetQuerySchema>;

export const saveGridSchema = z.object({
  ...unit,
  /** Left out: Week 1. */
  week: week.default(1),
  cells: z.array(cellSchema).max(7 * MAX_PERIODS, "Too many periods"),
  /** Left out: the week stays the way it was kept. */
  style: z.enum(TIMETABLE_STYLES, { errorMap: () => ({ message: "Choose how the week is kept" }) }).optional(),
  /**
   * What the school answered when it gave a period to another teacher (2026-12-10). `always`: the new teacher is the subject's main teacher, in
   * every period. `period`: only the periods the cells name; `topics` lets them write the subject's exam chapters too. `week` (2026-12-25, a
   * Week 1 save): as `period`, but only in Week 1; the weeks that follow Week 1 keep the teacher they had there (they get a timetable of their own).
   * `all` (2026-12-25, the owner: "week 3 me jo bhi ho hat jaye aur yahi rahe"): as `period`, and the weeks with a timetable of their own get this
   * lesson in that period too, in place of what they had there.
   */
  changes: z
    .array(
      z.object({
        subjectId: objectId,
        teacherId: objectId,
        previousTeacherId: objectId,
        scope: z.enum(["always", "period", "week", "all"], { errorMap: () => ({ message: "Choose how long the new teacher teaches" }) }),
        topics: z.boolean().default(false),
      })
    )
    .max(100, "Too many changes")
    .optional(),
  /**
   * Clear > Only the teachers (2026-12-25): the class's subjects lose their main teachers too, so the lessons that name nobody have no teacher.
   * A week with its own timetable keeps the teachers it had (its lessons name them).
   */
  clearTeachers: z.boolean().optional(),
});
export type SaveGridInput = z.infer<typeof saveGridSchema>;

/**
 * `POST /timetable/grid/reset` (2026-12-25, the owner: "week 1 reset kiya to sirf week 1 ka ho; checkbox do week 2 week 3 week 4, checked hai to
 * wahan bhi hata denge"): the week is emptied (or only its teachers taken away), and the weeks ticked with it. A week that is not ticked keeps what it
 * has. The class's one-day changes of those weeks go too.
 */
export const gridResetSchema = z.object({
  ...unit,
  week: week.default(1),
  /** The other weeks reset with it. */
  alsoWeeks: z.array(week).max(3, "Choose up to 3 more weeks").default([]),
  teachersOnly: z.boolean().default(false),
});
export type GridResetInput = z.infer<typeof gridResetSchema>;

/** `PUT /timetable/one-day`: one period of one date is given to another teacher; the week stays as it is. */
const isoDate = z.string({ required_error: "Choose the date" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date");
export const oneDaySchema = z
  .object({
    ...unit,
    date: isoDate.optional(),
    /** Several dates at once (2026-12-26): the same period on each. */
    dates: z.array(isoDate).min(1, "Choose the dates").max(31, "Choose up to 31 dates").optional(),
    period: z.number({ invalid_type_error: "Choose the period" }).int("Choose the period").min(1, "Choose the period").max(MAX_PERIODS, "Choose the period"),
    subjectId: objectId,
    teacherId: objectId,
  })
  .refine((v) => v.date !== undefined || v.dates !== undefined, { path: ["date"], message: "Choose the date" });
export type OneDayInput = z.infer<typeof oneDaySchema>;

/** `PUT /timetable/lesson-teacher`: one period of one lesson of the class's week is given to another teacher (the clash list of the timings page). */
export const lessonTeacherSchema = z.object({
  ...unit,
  day: z.number().int().min(1, "Choose a day from 1 to 7").max(7, "Choose a day from 1 to 7"),
  period: z.number({ invalid_type_error: "Choose the period" }).int("Choose the period").min(1, "Choose the period").max(MAX_PERIODS, "Choose the period"),
  subjectId: objectId,
  teacherId: objectId,
  /** The week whose own timetable holds the lesson (1 for one that follows Week 1). */
  week: week.default(1),
});
export type LessonTeacherInput = z.infer<typeof lessonTeacherSchema>;

/**
 * `POST /timetable/grid/free-teacher` (2026-12-25, the owner: "Dinesh ko yahin rakhna zaroori hai, doosri jagah se hat jaye"): the teacher stays in
 * this class's period, and the other classes' lessons that have them at that time are taken out (in every week this week's timetable serves).
 */
export const freeTeacherSchema = z.object({
  ...unit,
  week: week.default(1),
  day: z.number().int().min(1, "Choose a day from 1 to 7").max(7, "Choose a day from 1 to 7"),
  period: z.number({ invalid_type_error: "Choose the period" }).int("Choose the period").min(1, "Choose the period").max(MAX_PERIODS, "Choose the period"),
  teacherId: objectId,
});
export type FreeTeacherInput = z.infer<typeof freeTeacherSchema>;

/**
 * `PUT /timetable/teacher-periods`: a teacher is given a subject of a class and its periods, in one request. `slots` are the days (1 = Monday)
 * and period numbers to put the subject in; `periodsPerWeek` is asked of a subject the class does not study yet (the days say it when it is left out).
 */
const periodSlot = z.object({
  day: z.number().int().min(1, "Choose a day from 1 to 7").max(7, "Choose a day from 1 to 7"),
  period: z.number().int().min(1, "The first period is 1").max(MAX_PERIODS, `A day has up to ${MAX_PERIODS} periods`),
});

/** What one class's subject gets: the days and periods, and the answers to the two questions the window asks. */
const teacherPeriodsEntry = {
  ...unit,
  subjectId: objectId,
  periodsPerWeek: z
    .number({ invalid_type_error: "Enter the periods a week as a number" })
    .int("Enter whole periods")
    .min(1, "At least 1 period a week")
    .max(MAX_PERIODS_PER_WEEK, `Up to ${MAX_PERIODS_PER_WEEK} periods a week`)
    .optional(),
  slots: z
    .array(periodSlot)
    .max(7 * MAX_PERIODS, "Too many periods")
    .superRefine((slots, ctx) => {
      const seen = new Set<string>();
      for (const s of slots) {
        const at = `${s.day}:${s.period}`;
        if (seen.has(at)) return void ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${DAY_NAMES[s.day]} period ${s.period} is in the list twice` });
        seen.add(at);
      }
    }),
  /** The periods the class uses for another subject that the school agreed to give this one instead (2026-12-26: the tick under the red line);
   * with `week`, in that week only (without it, in every week of the row). */
  replace: z.array(periodSlot.extend({ week: z.number().int().min(1).max(4).optional() })).max(4 * 7 * MAX_PERIODS, "Too many periods").optional(),
  /** The weeks of the month the row is for (2026-12-26, the owner: "ho sakta hai Asha sirf starting ke 2 week tak padhaye"); every week when left out. */
  weeks: z
    .array(z.number().int().min(1, "Choose a week from 1 to 4").max(4, "Choose a week from 1 to 4"))
    .min(1, "Choose the weeks")
    .refine((list) => new Set(list).size === list.length, "A week is in the list twice")
    .optional(),
  /** The subject is taught by another teacher in this class and the school agreed to give it to this one (its periods go with it). */
  takeSubject: z.boolean().optional(),
  /** Only these periods are the teacher's, every week too: the subject keeps its teacher (2026-12-26, the How long question: "Only Monday, Period 1, every week"). */
  keepMain: z.boolean().optional(),
};

/**
 * `PUT /timetable/teacher-periods`: a teacher is given a subject of a class and its periods, in one request. `slots` are the days (1 = Monday)
 * and period numbers to put the subject in; `periodsPerWeek` is asked of a subject the class does not study yet (the days say it when it is left out).
 */
export const teacherPeriodsSchema = z.object({ ...teacherPeriodsEntry, teacherId: objectId });
export type TeacherPeriodsInput = z.infer<typeof teacherPeriodsSchema>;

/**
 * `PUT /timetable/teachers/:id/periods` (2026-12-26, the teacher's Assign class window): several classes' subjects and periods for one teacher,
 * all checked before any is kept.
 */
export const teacherPeriodsManySchema = z.object({
  entries: z.array(z.object(teacherPeriodsEntry)).min(1, "Add a class").max(20, "Up to 20 rows at a time"),
});
export type TeacherPeriodsManyInput = z.infer<typeof teacherPeriodsManySchema>;

/**
 * `POST /timetable/teachers/:id/periods/remove` (2026-12-26, the owner: "click karke remove kar paun", "delete icon do"): the teacher's periods of a
 * subject in a class are taken out, and the periods are left empty. `slots`: only those (a box of their timetable); without it, all of them.
 */
export const teacherPeriodsRemoveSchema = z.object({
  ...unit,
  subjectId: objectId,
  slots: z.array(periodSlot).min(1, "Choose the period").max(60, "Up to 60 periods at a time").optional(),
});
export type TeacherPeriodsRemoveInput = z.infer<typeof teacherPeriodsRemoveSchema>;

export const unitBodySchema = z.object(unit);

/** `POST /timetable/grid/publish`: the class is made live as a whole; `week` is the week whose timetable the answer shows (Week 1 when left out). */
export const publishSchema = z.object({ ...unit, week: week.default(1) });
export type PublishBody = z.infer<typeof publishSchema>;
export type UnitBody = z.infer<typeof unitBodySchema>;

/** The grid as it stands on the screen (kept as it is), to be filled; the same seed gives the same arrangement. */
export const autofillSchema = z.object({
  ...unit,
  /** The week being filled: what other classes have that week is what the fill avoids. Week 1 when left out. */
  week: week.default(1),
  cells: z.array(cellSchema).max(7 * MAX_PERIODS, "Too many periods"),
  seed: z.number().int().min(0).max(1_000_000_000).optional(),
});
export type AutofillBody = z.infer<typeof autofillSchema>;

/** One section's saved timetable, given to these sections of the same class. */
export const copySchema = z.object({
  ...unit,
  toSections: z.array(objectId).min(1, "Choose the sections to copy to").max(30, "Up to 30 sections"),
  replace: z.boolean().default(false),
});
export type CopyBody = z.infer<typeof copySchema>;

/** Gives one teacher's classes and lessons to another. */
/** `alsoLeave`: the other boards / branches they leave with it (staff/services/leaveSides.service.ts). */
export const replaceTeacherSchema = z
  .object({ withTeacherId: objectId, deactivate: z.boolean().default(false), alsoLeave: alsoLeave.optional() })
  .refine((value) => value.alsoLeave === undefined || value.deactivate, { path: ["alsoLeave"], message: "Other mediums are chosen only when a person leaves" });
export type ReplaceTeacherBody = z.infer<typeof replaceTeacherSchema>;

/** What the overview's class list can be asked: by name, and by where the timetable stands. The server does it, so a screen never downloads more than it shows. */
export const overviewQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(40)
    .optional()
    .transform((value) => value || undefined),
  status: z.enum(["all", "none", "draft", "published"]).default("all"),
});
export type OverviewQuery = z.infer<typeof overviewQuerySchema>;

// ---- Special days and arrangements (2026-11-22) -------------------------------------------------------------------------------------------

const DATE_MESSAGE = "Enter the date";
const dateText = z
  .string({ required_error: DATE_MESSAGE, invalid_type_error: DATE_MESSAGE })
  .refine(isRealDay, DATE_MESSAGE);

const programSchema = z
  .object({ name: label("name of the program", MAX_PROGRAM_NAME), start: clock, end: clock })
  .refine((v) => v.end > v.start, { message: "The program must end after it starts", path: ["end"] });


/**
 * One day with a timing of its own (a PTM, a half day): the date, what it is, the classes (none: the whole school) and the rows of that day (none:
 * no classes that day for them).
 */
export const specialDaySchema = z
  .object({
  date: dateText,
  /** The last day of days in a row (2026-11-23); left out: one day. */
  endDate: dateText.optional(),
  title: label("name of the day", MAX_SPECIAL_TITLE),
  classIds: z
    .array(objectId)
    .max(200, "Too many classes")
    .default([])
    .transform((ids) => [...new Set(ids)]),
  slots: z.array(slotSchema).max(60, "Too many rows").default([]),
  activity: programSchema.nullable().optional(),
  note: z.string().trim().max(MAX_SPECIAL_NOTE, `Keep the note under ${MAX_SPECIAL_NOTE} characters`).regex(/^[^<>]*$/, "The note cannot contain < or >").nullable().optional(),
  // No money here since 2026-12-07: an event's money is on the Events tab (docs/events.md). Sent anyway, it is dropped.
})
  .refine((v) => !v.endDate || v.endDate >= v.date, { message: "The last day cannot be before the first", path: ["endDate"] })
  .refine((v) => !v.endDate || (Date.parse(v.endDate) - Date.parse(v.date)) / 86_400_000 < MAX_SPECIAL_DAYS, { message: `Up to ${MAX_SPECIAL_DAYS} days in a row`, path: ["endDate"] })
  // 2026-12-23: the same limits as the school's week (a period up to an hour, a lunch up to 40 minutes, no row inside another); no rows is a day without classes.
  .superRefine((v, ctx) => {
    if (v.slots.length === 0) return;
    const [first] = slotProblems(v.slots);
    if (first) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["slots"], message: first.message });
  });
export type SpecialDayInput = z.infer<typeof specialDaySchema>;

/** The day the arrangement page shows. */
export const arrangementQuerySchema = z.object({ date: dateText });
export type ArrangementQuery = z.infer<typeof arrangementQuerySchema>;

/** Which week of my class's timetable: 0 is this one, 1 the next, -1 the one before (the lessons are the same; its exams, holidays and special days are of that week). */
/** `GET /timetable/teachers/:id?week=` (2026-12-26): the teacher's timetable as Week 1 to 4 has it; the week today is in when left out. */
export const teacherWeekQuerySchema = z.object({ week: z.coerce.number().int().min(1, "Choose a week from 1 to 4").max(4, "Choose a week from 1 to 4").optional() });

export const myClassWeekQuerySchema = z.object({ week: z.coerce.number().int().min(-4).max(8).optional() });
export type MyClassWeekQuery = z.infer<typeof myClassWeekQuerySchema>;

/** The day of a teacher's own periods their home shows. */
export const myDayQuerySchema = z.object({ date: dateText });
export type MyDayQuery = z.infer<typeof myDayQuerySchema>;

/** A substitute for one lesson of an absent teacher on a day (`substituteTeacherId` null takes the substitute away). */
export const arrangementSchema = z.object({
  date: dateText,
  classId: objectId,
  sectionId: objectId.nullable().default(null),
  period: z.number({ invalid_type_error: "Choose the period" }).int().min(1, "Choose the period").max(MAX_PERIODS, "Choose the period"),
  absentTeacherId: objectId,
  substituteTeacherId: objectId.nullable(),
});
export type ArrangementInput = z.infer<typeof arrangementSchema>;

/** The teacher who was away has come and takes the rest of a period back from the substitute (2026-11-24). */
export const handBackSchema = z.object({
  date: dateText,
  classId: objectId,
  sectionId: objectId.nullable().default(null),
  period: z.number({ invalid_type_error: "Choose the period" }).int().min(1, "Choose the period").max(MAX_PERIODS, "Choose the period"),
  absentTeacherId: objectId,
});
export type HandBackInput = z.infer<typeof handBackSchema>;

/** Who takes a class's student attendance on a day when its class teacher is away (`coverTeacherId` null takes the cover away; 2026-11-24). */
export const attendanceCoverSchema = z.object({
  date: dateText,
  classId: objectId,
  sectionId: objectId.nullable().default(null),
  absentTeacherId: objectId,
  coverTeacherId: objectId.nullable(),
});
export type AttendanceCoverInput = z.infer<typeof attendanceCoverSchema>;
