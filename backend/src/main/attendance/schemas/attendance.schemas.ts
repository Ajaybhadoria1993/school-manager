import { z } from "zod";
import { dayText, objectId } from "../../classroom/schemas/classroom.schemas";
import { STAFF_MEMBER_ROLE_KEYS } from "../../staff/constants";
import { clockToMinutes } from "../../timetable/time";
import { MAX_RANGE_DAYS } from "../constants";
import { ATTENDANCE_METHODS } from "../models/AttendanceQr";
import { HALF_DAY_CUTS, MAX_PAID_LEAVE_DAYS, MAX_PAID_PER_MONTH, PAID_LEAVE_PEOPLE } from "../models/PaidLeaveRule";
import { MAX_NOTE, SCHOOL_MARKS } from "../models/TeacherAttendance";

/** The request shapes of attendance for the school. */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Two real days, the first not after the last, a year at most apart. */
const inOrder = (v: { from: string; to: string }, ctx: z.RefinementCtx) => {
  const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / DAY_MS + 1;
  if (days < 1) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "The last day cannot be before the first day" });
  else if (days > MAX_RANGE_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["to"], message: "Choose a year or less" });
};

/** The most letters a search box of these sheets takes (the frontend's boxes stop at 60 too). */
const MAX_SEARCH = 60;
const searchText = z.string().trim().max(MAX_SEARCH, `The search is up to ${MAX_SEARCH} letters`).optional();
const rangeShape = { from: dayText("first day"), to: dayText("last day") };

export const rangeQuerySchema = z.object(rangeShape).superRefine(inOrder);
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

/** The teachers' sheet (2026-11-22): with a class, only the teachers of that class this year; with a search, only those whose name, code or post holds it. */
export const teacherSheetQuerySchema = z.object({ ...rangeShape, classId: objectId.optional(), search: searchText }).superRefine(inOrder);
export type TeacherSheetQuery = z.infer<typeof teacherSheetQuerySchema>;

/** The staff's sheet (2026-11-22): with a department (the staff member's role), only that department; with a search, only those it finds. */
export const staffSheetQuerySchema = z
  .object({ ...rangeShape, role: z.enum(STAFF_MEMBER_ROLE_KEYS, { errorMap: () => ({ message: "Choose a department of the list" }) }).optional(), search: searchText })
  .superRefine(inOrder);
export type StaffSheetQuery = z.infer<typeof staffSheetQuerySchema>;

/** A class, a section of it, "all" (every section of the class) or "none" (a class that is not split). */
export const studentsQuerySchema = z
  .object({
    classId: objectId,
    sectionId: z.union([z.literal("all"), z.literal("none"), objectId]).optional().default("all"),
    from: dayText("first day"),
    to: dayText("last day"),
  })
  .superRefine(inOrder);
export type StudentsQuery = z.infer<typeof studentsQuerySchema>;

/**
 * The day of every class (2026-11-22): one day; with a class, only that class (with a section of it, only that section; "none" for a class that is
 * not split); with a search, only the children whose name, admission number or roll number holds the words.
 */
export const dayQuerySchema = z
  .object({
    date: dayText("day"),
    classId: objectId.optional(),
    sectionId: z.union([z.literal("none"), objectId]).optional(),
    search: searchText,
  })
  .superRefine((v, ctx) => {
    if (v.sectionId && !v.classId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["classId"], message: "Choose the class of the section" });
  });
export type DayQuery = z.infer<typeof dayQuerySchema>;

export const myDayQuerySchema = z.object({ date: dayText("day").optional() });
export type MyDayQuery = z.infer<typeof myDayQuerySchema>;

export const monthQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Write the month as YYYY-MM").optional() });
export type MonthQuery = z.infer<typeof monthQuerySchema>;

export const teacherIdParamSchema = z.object({ teacherId: objectId });
export const studentIdParamSchema = z.object({ studentId: objectId });

/** The school marks a teacher's day: Present (with the time they came, now or the start of school when left out), Absent or Leave, with a note. */
/** The longest leave the school marks at once. */
const MAX_MARKED_LEAVE_DAYS = 60;
export const setTeacherDaySchema = z.object({
  date: dayText("day"),
  status: z.enum(SCHOOL_MARKS, { errorMap: () => ({ message: "Present, half day, absent or leave" }) }),
  time: z
    .string({ invalid_type_error: "Enter a time like 9:30 AM" })
    .refine((v) => clockToMinutes(v) !== null, "Enter a time like 9:30 AM")
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
  note: z
    .string({ invalid_type_error: "The note must be text" })
    .trim()
    .max(MAX_NOTE, `The note is up to ${MAX_NOTE} letters`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  /**
   * Present or half day with no time (2026-12-26: the reception marks the sheet for one who did not scan): the day is theirs, on time, with no
   * "came at". Without it a day of today with no time is now.
   */
  noTime: z.boolean({ invalid_type_error: "noTime is true or false" }).optional(),
  /** A leave of many days (2026-12-26, the owner: "leave per wo pucha h kb s kb tk reason k sth"): the last day; the working days between are Leave. */
  toDate: dayText("last day")
    .nullable()
    .optional()
    .transform((v) => v ?? undefined),
}).superRefine((v, ctx) => {
  if (!v.toDate) return;
  if (v.status !== "leave") ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: "Only a leave has a last day" });
  else if (v.toDate < v.date) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: "The last day cannot be before the first" });
  else if ((Date.parse(v.toDate) - Date.parse(v.date)) / 86_400_000 >= MAX_MARKED_LEAVE_DAYS) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: `A leave is up to ${MAX_MARKED_LEAVE_DAYS} days` });
});
export type SetTeacherDayInput = z.infer<typeof setTeacherDaySchema>;

/** Undo of the school's last mark of a day (2026-12-26). */
export const undoDaySchema = z.object({ date: dayText("day") });
export type UndoDayInput = z.infer<typeof undoDaySchema>;

// ---- Leave of the teachers and the staff (2026-11-24) ----------------------------------------------------------------------------------

const MAX_LEAVE_REASON_LETTERS = 300;
const MAX_LEAVE_RANGE = 60;
/** A proper reason (2026-12-30, the owner: "with proper reason"): a word of three letters at least, in any script. "x", "." and "123" say nothing. */
const SAYS_SOMETHING = /(?:[\p{L}\p{M}][^\p{L}\p{M}]*){3}/u;

/** A teacher or staff member applies: the first day, the last (left out: one day) and why. Today or a day to come is the server's check (it knows today). */
export const applyStaffLeaveSchema = z
  .object({
    fromDate: dayText("first day"),
    toDate: dayText("last day").nullable().optional(),
    reason: z
      .string({ required_error: "Write why you need the leave", invalid_type_error: "Write why you need the leave" })
      .trim()
      .max(MAX_LEAVE_REASON_LETTERS, `The reason is up to ${MAX_LEAVE_REASON_LETTERS} letters`)
      .regex(SAYS_SOMETHING, "Write why you need the leave"),
  })
  .superRefine((v, ctx) => {
    if (!v.toDate) return;
    if (v.toDate < v.fromDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: "The last day cannot be before the first day" });
    else if ((Date.parse(`${v.toDate}T00:00:00Z`) - Date.parse(`${v.fromDate}T00:00:00Z`)) / DAY_MS + 1 > MAX_LEAVE_RANGE) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toDate"], message: `A leave is up to ${MAX_LEAVE_RANGE} days` });
    }
  });
export type ApplyStaffLeaveInput = z.infer<typeof applyStaffLeaveSchema>;

/**
 * The school's list of applications: the unanswered ones (the default) or all, of everyone or only teachers or only staff. The unanswered ones
 * are `new` until their last day has passed and `late` after it (2026-12-30).
 */
export const staffLeaveQuerySchema = z.object({
  status: z.enum(["pending", "new", "late", "all"]).default("pending"),
  who: z.enum(["all", "teacher", "staff"]).default("all"),
});
export type StaffLeaveQuery = z.infer<typeof staffLeaveQuerySchema>;

export const decideStaffLeaveSchema = z.object({
  status: z.enum(["approved", "declined"], { errorMap: () => ({ message: "Approve or decline" }) }),
  note: z
    .string({ invalid_type_error: "The note must be text" })
    .trim()
    .max(MAX_LEAVE_REASON_LETTERS, `The note is up to ${MAX_LEAVE_REASON_LETTERS} letters`)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
});
export type DecideStaffLeaveInput = z.infer<typeof decideStaffLeaveSchema>;

export const leaveIdParamSchema = z.object({ id: objectId });
export const qrRequestIdParamSchema = z.object({ id: objectId });

// ---- Half day, and leaving early (2026-12-18) ----------------------------------------------------------------------------------------

const TOLD_MESSAGE = "Tick that you have told the management team";
const halfDayReason = z
  .string({ required_error: "Write why you are taking a half day", invalid_type_error: "Write why you are taking a half day" })
  .trim()
  .min(1, "Write why you are taking a half day")
  .max(MAX_NOTE, `At most ${MAX_NOTE} letters`);

/** A half day from their own login: why, and that the management team has been told. */
export const halfDaySchema = z.object({ reason: halfDayReason, told: z.literal(true, { errorMap: () => ({ message: TOLD_MESSAGE }) }) });
export type HalfDayInput = z.infer<typeof halfDaySchema>;

/** What a scan on the way out before school ends says: a half day (with the tick), or another reason. */
const earlySchema = z
  .object({
    halfDay: z.boolean({ required_error: "Choose half day or another reason", invalid_type_error: "Choose half day or another reason" }),
    reason: z.string({ invalid_type_error: "Write why you are leaving early" }).trim().max(MAX_NOTE, `At most ${MAX_NOTE} letters`).optional().default(""),
    told: z.boolean().optional().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.halfDay && !v.told) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["told"], message: TOLD_MESSAGE });
    if (!v.halfDay && !v.reason) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Write why you are leaving early" });
  });

/** What the app read from the QR picture. */
/** Where the phone is (2026-12-16): sent when the school has a pin and marking is tied to it (services/atSchool.ts). */
const spotSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0),
});

export const scanQrSchema = z.object({ early: earlySchema.optional(), location: spotSchema.optional(), code: z.string({ required_error: "Scan the QR code" }).trim().min(1, "Scan the QR code").max(300, "This is not your school's attendance QR code.") });
export type ScanQrInput = z.infer<typeof scanQrSchema>;

/** "I am present" (2026-12-08): on a day of approved leave the person ticks that they came anyway. */
export const markPresentSchema = z.object({ location: spotSchema.optional(), evenOnLeave: z.boolean({ invalid_type_error: "Tick or untick it" }).optional().default(false) }).default({});
export type MarkPresentInput = z.infer<typeof markPresentSchema>;

/** Taking back one's own present mark, within 30 minutes: why (2026-12-08). */
export const undoPresentSchema = z.object({
  reason: z
    .string({ required_error: "Write why you are taking it back", invalid_type_error: "Write why you are taking it back" })
    .trim()
    .min(3, "Write why you are taking it back")
    .max(MAX_NOTE, `At most ${MAX_NOTE} letters`),
});
export type UndoPresentInput = z.infer<typeof undoPresentSchema>;

/** How the school's teachers and staff mark their attendance (2026-12-08). */
export const attendanceRuleSchema = z.object({
  method: z.enum(ATTENDANCE_METHODS, { errorMap: () => ({ message: "Choose the button or the QR code" }) }),
  scanOut: z.boolean({ required_error: "Say whether they scan when leaving", invalid_type_error: "Say whether they scan when leaving" }),
});
export type AttendanceRuleInput = z.infer<typeof attendanceRuleSchema>;
export const staffIdParamSchema = z.object({ staffId: objectId });

/** The school's paid leave rule (2026-12-23): whole days a year; a role and a person once each. */
const paidDays = z.number({ invalid_type_error: "Write the days as a number" }).int("Write whole days").min(0, "Days cannot be less than 0").max(MAX_PAID_LEAVE_DAYS, `Up to ${MAX_PAID_LEAVE_DAYS} days`);
/** The most paid days in one month: left empty, there is no limit a month. */
const perMonth = z.number({ invalid_type_error: "Write the days as a number" }).int("Write whole days").min(0, "Days cannot be less than 0").max(MAX_PAID_PER_MONTH, `Up to ${MAX_PAID_PER_MONTH} days a month`).nullable().default(null);
export const paidLeaveRuleSchema = z.object({
  teacherDays: paidDays,
  teacherPerMonth: perMonth,
  staffDays: paidDays,
  staffPerMonth: perMonth,
  roles: z.array(z.object({ role: z.enum(STAFF_MEMBER_ROLE_KEYS, { errorMap: () => ({ message: "Choose a role of the list" }) }), days: paidDays, perMonth })).max(40),
  extras: z.array(z.object({ personType: z.enum(PAID_LEAVE_PEOPLE), personId: objectId, days: paidDays })).max(500),
  /** What a half day costs in pay (a share of a day), and whether it takes half a day of paid leave first. */
  halfDayCut: z.number().refine((v) => (HALF_DAY_CUTS as readonly number[]).includes(v), "A half day costs nothing, half a day or a whole day").default(0),
  halfDayUsesLeave: z.boolean().default(false),
});
export type PaidLeaveRuleInput = z.infer<typeof paidLeaveRuleSchema>;
