import { listedOnce } from "../../../utils/listedOnce";
import { MAX_CHAPTER_FILES, MAX_EXAM_CHAPTERS } from "../models/ExamChapters";
import { z } from "zod";
import { clockToMinutes } from "../../timetable/time";
import { MAX_ROLL_NUMBER, ROLL_NUMBER_MESSAGE } from "../../students/constants";
import { EXAM_SCOPES, EXAM_TYPES, MAX_DURATION, MAX_DUTY_TEACHERS, MAX_EXAM_NAME, MAX_NOTE, MAX_PAPER_PARTS, MAX_PAPERS_AT_ONCE, MAX_PART_NAME, MAX_REPORT_BEFORE, MAX_ROLLS_AT_ONCE, MAX_ROOM, MAX_TOPIC, MIN_DURATION, MIN_REPORT_BEFORE } from "../constants";

/** The request shapes of Test & Exam. The rules that need the school's records (inside the year, clashes) are the service's, in the same words. */

const OBJECT_ID = /^[a-f\d]{24}$/i;
export const examIdParamSchema = z.object({ id: z.string().regex(OBJECT_ID, "Invalid id") });
export const fileIdParamSchema = z.object({ id: z.string().regex(OBJECT_ID, "Invalid id") });
export const paperParamsSchema =z.object({ id: z.string().regex(OBJECT_ID, "Invalid id"), paperId: z.string().regex(OBJECT_ID, "Invalid id") });

/** A calendar day as "2026-09-15" (a real day, not "2026-02-31"). */
const day = (message: string) =>
  z
    .string({ required_error: message, invalid_type_error: message })
    .refine((v) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
      const parsed = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v;
    }, message);

/** A time of day as "09:30". */
const clock = (message: string) => z.string({ required_error: message, invalid_type_error: message }).refine((v) => clockToMinutes(v) !== null, message);

/** Left out stays left out (a change that does not mention it keeps it); an empty one, or null, clears it. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

const name = z.string({ required_error: "Enter the exam name", invalid_type_error: "Enter the exam name" }).trim().min(1, "Enter the exam name").max(MAX_EXAM_NAME, `The name is up to ${MAX_EXAM_NAME} letters`).regex(/^[^<>]*$/, "The name cannot contain < or >");
const type = z.enum(EXAM_TYPES, { errorMap: () => ({ message: "Choose what it is" }) });

const lastDayAfterFirst = (v: { startDate?: string; endDate?: string | null }, ctx: z.RefinementCtx) => {
  if (v.startDate && v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endDate"], message: "The last day cannot be before the first day" });
};

/** Whom the exam is for (2026-11-26): the whole school, or the departments or the classes it names (at least one). */
const scope = z.enum(EXAM_SCOPES, { errorMap: () => ({ message: "Choose whom the exam is for" }) });
const idList = (message: string) => z.array(z.string().regex(OBJECT_ID, message), { invalid_type_error: message }).max(200, message).transform((ids) => [...new Set(ids)]);
const departmentIds = idList("Choose departments of this school");
const examClassIds = idList("Choose classes of this school");
const namesWhom = (v: { scope?: string; departmentIds?: string[]; classIds?: string[] }, ctx: z.RefinementCtx) => {
  if (v.scope === "departments" && (v.departmentIds ?? []).length === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["departmentIds"], message: "Choose the departments" });
  if (v.scope === "classes" && (v.classIds ?? []).length === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["classIds"], message: "Choose the classes" });
};

/** Minutes before a paper to come (null: none). */
const REPORT = `Come before the exam is ${MIN_REPORT_BEFORE} minutes to ${MAX_REPORT_BEFORE / 60} hours`;
const reportBefore = z.number({ invalid_type_error: REPORT }).int(REPORT).min(MIN_REPORT_BEFORE, REPORT).max(MAX_REPORT_BEFORE, REPORT).nullable().optional();

/** How much of the exam counts in the year's final result (the marksheet); 0 leaves it off. */
const COUNTS = "0 to 100 per cent";
const counts = z.number({ invalid_type_error: COUNTS }).int(COUNTS).min(0, COUNTS).max(100, COUNTS).optional();

export const createExamSchema = z
  .object({
    name,
    type,
    startDate: day("Choose the first day"),
    endDate: day("Choose the last day").nullable().optional(),
    schoolStart: clock("Enter the time school starts").nullable().optional(),
    schoolEnd: clock("Enter the time school ends").nullable().optional(),
    scope: scope.optional().default("school"),
    departmentIds: departmentIds.optional().default([]),
    classIds: examClassIds.optional().default([]),
    note: optionalText(MAX_NOTE, `The note is up to ${MAX_NOTE} letters`),
    reportBefore,
    counts,
  })
  .superRefine(lastDayAfterFirst)
  .superRefine(namesWhom);
export type CreateExamInput = z.infer<typeof createExamSchema>;

/** A change of whom it is for sends the scope with its list (the list alone keeps the scope). */
export const updateExamSchema = z
  .object({
    name: name.optional(),
    type: type.optional(),
    startDate: day("Choose the first day").optional(),
    endDate: day("Choose the last day").optional(),
    schoolStart: clock("Enter the time school starts").nullable().optional(),
    schoolEnd: clock("Enter the time school ends").nullable().optional(),
    scope: scope.optional(),
    departmentIds: departmentIds.optional(),
    classIds: examClassIds.optional(),
    note: optionalText(MAX_NOTE, `The note is up to ${MAX_NOTE} letters`),
    reportBefore,
    counts,
  })
  .superRefine(lastDayAfterFirst)
  .superRefine(namesWhom);
export type UpdateExamInput = z.infer<typeof updateExamSchema>;

/** When the classes of an exam write: for all of them, or the own time of one class. */
export const examTimingSchema = z
  .object({
    for: z.enum(["all", "class"], { errorMap: () => ({ message: "Choose all classes or one class" }) }),
    /** The class whose own time it is; for all: the class that goes back to the common time. */
    classId: z.string({ invalid_type_error: "Choose a class" }).regex(OBJECT_ID, "Choose a class").optional(),
    startTime: clock("Enter the start time"),
    endTime: clock("Enter the end time"),
  })
  .superRefine((v, ctx) => {
    const say = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (v.for === "class" && !v.classId) say("classId", "Choose a class");
    const minutes = (clockToMinutes(v.endTime) ?? 0) - (clockToMinutes(v.startTime) ?? 0);
    if (minutes <= 0) say("endTime", "The exam must end after it starts");
    else if (minutes < MIN_DURATION || minutes > MAX_DURATION) say("endTime", `The time is ${MIN_DURATION} minutes to ${MAX_DURATION / 60} hours`);
  });
export type ExamTimingInput = z.infer<typeof examTimingSchema>;

/** Without a status: the active exams. "inactive": the ones made inactive. */
export const listExamsQuerySchema = z.object({ status: z.enum(["upcoming", "running", "over", "inactive"]).optional() });
export type ListExamsQuery = z.infer<typeof listExamsQuerySchema>;

// ---- Papers ----------------------------------------------------------------------------------------------------------------------------
const classId = z.string({ required_error: "Choose classes of this school", invalid_type_error: "Choose classes of this school" }).regex(OBJECT_ID, "Choose classes of this school");
const subjectId = z.string({ required_error: "Choose a subject of this school", invalid_type_error: "Choose a subject of this school" }).regex(OBJECT_ID, "Choose a subject of this school");
const DURATION = `The time is ${MIN_DURATION} minutes to ${MAX_DURATION / 60} hours`;
const duration = z.number({ required_error: DURATION, invalid_type_error: DURATION }).int(DURATION).min(MIN_DURATION, DURATION).max(MAX_DURATION, DURATION);
const MARKS = "The marks are 1 to 1000";
const maxMarks = z.number({ invalid_type_error: MARKS }).int(MARKS).min(1, MARKS).max(1000, MARKS).nullable().optional();
const topic = optionalText(MAX_TOPIC, `The syllabus is up to ${MAX_TOPIC} letters`);
/** Who enters the marks of one paper (a paper that is no subject of the class: an oral, a practical); null: the subject's own teachers. */
const markTeacher = z.string({ invalid_type_error: "Choose a teacher of this school" }).regex(OBJECT_ID, "Choose a teacher of this school").nullable().optional();

/** True: the subject is given as a grade; false: in marks. Left out on a change, it stays as it was. */
const gradeOnly = z.boolean({ invalid_type_error: "Choose marks or grade" }).optional();

/**
 * The lines of a paper (2026-12-23): two or more, each with a name of the school's own and the marks it is out of, or null for a line that takes a grade only.
 * None (an empty list) is one box. Sent on a change, an empty list takes the lines off; left out, they stay.
 */
const NAME_PART = "Name every line";
const partsOfPaper = z
  .array(
    z.object({
      name: z.string({ required_error: NAME_PART, invalid_type_error: NAME_PART }).trim().min(1, NAME_PART).max(MAX_PART_NAME, `A line's name is up to ${MAX_PART_NAME} letters`),
      max: z.number({ invalid_type_error: MARKS }).int(MARKS).min(1, MARKS).max(1000, MARKS).nullable(),
      // Another day than the paper's (an oral, a practical); null: with the paper. Left out on a change, the line keeps the day it has.
      date: day("Choose the day").nullable().optional(),
      // Its own time, both or neither; null: the paper's. Left out on a change, it keeps the time it has.
      startTime: clock("Enter the start time").nullable().optional(),
      endTime: clock("Enter the end time").nullable().optional(),
    })
  )
  .max(MAX_PAPER_PARTS, `A paper has up to ${MAX_PAPER_PARTS} lines`)
  .superRefine((lines, ctx) => {
    if (lines.length === 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Give a paper two lines or more, or none" });
    const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
    const twice = lines.findIndex((l, i) => lines.findIndex((x) => key(x.name) === key(l.name)) !== i);
    if (twice >= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [twice, "name"], message: `${lines[twice].name} is in this paper twice` });
    lines.forEach((l, i) => {
      const say = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, "endTime"], message: `${l.name}: ${message}` });
      if (!l.startTime !== !l.endTime) return say("give the time it starts and the time it ends");
      if (!l.startTime || !l.endTime) return;
      const minutes = (clockToMinutes(l.endTime) ?? 0) - (clockToMinutes(l.startTime) ?? 0);
      if (minutes <= 0) say("it must end after it starts");
      else if (minutes < MIN_DURATION || minutes > MAX_DURATION) say(`the time is ${MIN_DURATION} minutes to ${MAX_DURATION / 60} hours`);
    });
    const total = lines.reduce((sum, l) => sum + (l.max ?? 0), 0);
    if (total > 1000) ctx.addIssue({ code: z.ZodIssueCode.custom, message: MARKS });
  })
  .optional();

const paperRow = z.object({
  subjectId,
  date: day("Choose the day"),
  startTime: clock("Enter the start time"),
  durationMinutes: duration,
  maxMarks,
  parts: partsOfPaper,
  gradeOnly,
  topic,
  teacherId: markTeacher,
});

/** Several rows for the same classes at once: "set the timetable of these classes". */
export const addPapersSchema = z.object({
  classIds: z.array(classId, { required_error: "Choose at least one class" }).min(1, "Choose at least one class").transform((ids) => [...new Set(ids)]),
  papers: z.array(paperRow, { required_error: "Add at least one paper" }).min(1, "Add at least one paper").max(MAX_PAPERS_AT_ONCE, `Add up to ${MAX_PAPERS_AT_ONCE} papers at a time`),
});
export type AddPapersInput = z.infer<typeof addPapersSchema>;

export const updatePaperSchema = z.object({
  classIds: z.array(classId).min(1, "Choose at least one class").transform((ids) => [...new Set(ids)]).optional(),
  subjectId: subjectId.optional(),
  date: day("Choose the day").optional(),
  startTime: clock("Enter the start time").optional(),
  durationMinutes: duration.optional(),
  maxMarks,
  parts: partsOfPaper,
  gradeOnly,
  topic,
  teacherId: markTeacher,
});
export type UpdatePaperInput = z.infer<typeof updatePaperSchema>;

// ---- The children of an exam, their roll numbers and rooms (2026-11-27) ---------------------------------------------------------------
/** A class of the exam and one of its sections (left out: every section); no class at all: every child of the exam (2026-12-03). */
export const rosterQuerySchema = z
  .object({
    classId: z.string().regex(OBJECT_ID, "Choose a class").optional(),
    sectionId: z.string().regex(OBJECT_ID, "Choose a section").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.sectionId && !v.classId) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["classId"], message: "Choose a class" });
  });
export type RosterQuery = z.infer<typeof rosterQuerySchema>;

const ROLL = ROLL_NUMBER_MESSAGE;
const rollNumber = z.number({ invalid_type_error: ROLL }).int(ROLL).min(1, ROLL).max(MAX_ROLL_NUMBER, ROLL);

/** Roll numbers of some children at once (null clears one): each child's own in their class or section. */
export const rollNumbersSchema = z.object({
  rows: z
    .array(z.object({ studentId: z.string().regex(OBJECT_ID, "Invalid child"), rollNumber: rollNumber.nullable() }), { required_error: "Give at least one roll number" })
    .min(1, "Give at least one roll number")
    .max(MAX_ROLLS_AT_ONCE, `Up to ${MAX_ROLLS_AT_ONCE} roll numbers at a time`),
});
export type RollNumbersInput = z.infer<typeof rollNumbersSchema>;

/** A room and the run of roll numbers of a class (or one of its sections) that sit in it. */
export const roomSchema = z
  .object({
    room: z.string({ required_error: "Enter the room" }).trim().min(1, "Enter the room").max(MAX_ROOM, `The room is up to ${MAX_ROOM} letters`),
    classId: z.string({ required_error: "Choose the class" }).regex(OBJECT_ID, "Choose the class"),
    sectionId: z.string().regex(OBJECT_ID, "Choose the section").nullable().optional().default(null),
    fromRoll: rollNumber,
    toRoll: rollNumber,
  })
  .superRefine((v, ctx) => {
    if (v.toRoll < v.fromRoll) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["toRoll"], message: "The last roll number cannot be before the first" });
  });
export type RoomInput = z.infer<typeof roomSchema>;
export const roomParamsSchema = z.object({ id: z.string().regex(OBJECT_ID, "Invalid id"), roomId: z.string().regex(OBJECT_ID, "Invalid id") });

/** The teachers on duty in a room for the whole exam (2026-11-27): one or two; none leaves the room with nobody. */
export const dutySchema = z.object({
  room: z.string({ required_error: "Choose the room" }).trim().min(1, "Choose the room").max(MAX_ROOM, "Choose the room"),
  teacherIds: z
    .array(z.string().regex(OBJECT_ID, "Choose teachers of this school"), { required_error: "Choose the teachers", invalid_type_error: "Choose the teachers" })
    .transform((ids) => [...new Set(ids)])
    .refine((ids) => ids.length <= MAX_DUTY_TEACHERS, `Up to ${MAX_DUTY_TEACHERS} teachers in a room`),
});
export type DutyInput = z.infer<typeof dutySchema>;

// ---- What a class's teachers and the school see, and the marks -------------------------------------------------------------------------
/** A class, and one of its sections ("none" for a class that is not split), and a day whose week is wanted (today's when left out). */
export const classExamsQuerySchema = z.object({
  classId: z.string({ required_error: "Choose a class" }).regex(OBJECT_ID, "Choose a class"),
  sectionId: z.union([z.literal("none"), z.string().regex(OBJECT_ID, "Choose a section")]).optional().default("none"),
  date: day("Choose a day").optional(),
});
export type ClassExamsQuery = z.infer<typeof classExamsQuerySchema>;

/** A teacher's Exams page (2026-12-03): the exam they have open (left out: the first of the list). */
export const teacherExamsQuerySchema = z.object({ examId: z.string().regex(OBJECT_ID, "Invalid id").optional() });
export type TeacherExamsQuery = z.infer<typeof teacherExamsQuerySchema>;

/** A teacher's marksheets (2026-12-04): of one exam. */
export const teacherResultsQuerySchema = z.object({ examId: z.string({ required_error: "Choose an exam" }).regex(OBJECT_ID, "Invalid id") });
export type TeacherResultsQuery = z.infer<typeof teacherResultsQuerySchema>;

/** The school's Result, searched by a student's name or admission number. */
export const resultSearchQuerySchema = z.object({ q: z.string({ required_error: "Type at least 2 letters" }).trim().min(2, "Type at least 2 letters").max(60, "Too long") });
export type ResultSearchQuery = z.infer<typeof resultSearchQuerySchema>;

/** A parent's read of a child's exams: the day whose week is wanted (today's when left out). */
export const childExamsQuerySchema = z.object({ date: day("Choose a day").optional() });
export type ChildExamsQuery = z.infer<typeof childExamsQuerySchema>;

export const paperIdParamSchema = z.object({ paperId: z.string().regex(OBJECT_ID, "Invalid id") });
export const marksSheetQuerySchema = classExamsQuerySchema.pick({ classId: true, sectionId: true });
export type MarksSheetQuery = z.infer<typeof marksSheetQuerySchema>;

/** Publishing a class's report cards (2026-12-17), and taking it back: the class (section) of the exam. */
export const publishReportsSchema = z.object({
  classId: z.string({ required_error: "Choose a class" }).regex(OBJECT_ID, "Invalid id"),
  sectionId: z.string().regex(OBJECT_ID, "Invalid id").nullable(),
});
export type PublishReportsInput = z.infer<typeof publishReportsSchema>;

/** Sending children's results to the parents' app (2026-12-22), and taking them back: the children of the class (section) chosen. */
export const releaseSchema = publishReportsSchema.extend({
  studentIds: z.array(z.string().regex(OBJECT_ID, "Invalid id")).min(1, "Choose at least one child").max(500, "Choose up to 500 children"),
  /** The school's decision to send a child whose fees are due. */
  allowDues: z.boolean().default(false),
});
export type ReleaseInput = z.infer<typeof releaseSchema>;
export const withdrawReleaseSchema = releaseSchema.omit({ allowDues: true });
export type WithdrawReleaseInput = z.infer<typeof withdrawReleaseSchema>;

/** The class teacher's remark on one child's report card: the words of the school's own remark (up to 300 letters, no < or >); empty takes it away. */
export const classRemarkSchema = publishReportsSchema.extend({
  studentId: z.string({ required_error: "Choose a child" }).regex(OBJECT_ID, "Invalid id"),
  remark: z
    .string({ invalid_type_error: "The remark must be text" })
    .trim()
    .max(300, "Keep the remark under 300 characters")
    .regex(/^[^<>]*$/, "The remark cannot contain < or >"),
});
export type ClassRemarkInput = z.infer<typeof classRemarkSchema>;

const MARK_STEP = "Marks are whole or half marks";
/** Marks of the children of one class or section in one paper: a number, or absent. A child left out keeps what they had; marks and no absence, or neither, clears them. */
/** A grade given where marks would be: one of the school's own (services/grading.ts says which). */
const GRADE = "Choose one of the school's grades";
const gradeName = z.string({ invalid_type_error: GRADE }).trim().min(1, GRADE).max(12, GRADE);
const lineMarks = z.number({ invalid_type_error: "Enter the marks" }).min(0, "Marks cannot be below 0").multipleOf(0.5, MARK_STEP).nullable();
/** What one child is given: a number, a grade, the lines of a split paper, or Absent. A change request carries the same (docs/requests.md). */
export const givenMarksSchema = z.object({
  marks: lineMarks,
  absent: z.boolean().optional().default(false),
  /** A grade instead of the marks. Left out by a screen that knows numbers only (it then keeps a grade whose number is unchanged). */
  grade: gradeName.nullable().optional(),
  /** Line by line, when the paper is split into lines. */
  parts: z.array(z.object({ name: z.string().max(20), marks: lineMarks, grade: gradeName.nullable().default(null), /** Away for this line only; left out by an app from before. */ absent: z.boolean().optional() })).max(6).optional(),
});
export type GivenMarks = z.infer<typeof givenMarksSchema>;
export const saveExamMarksSchema = z.object({
  classId,
  sectionId: z.string().regex(OBJECT_ID, "Choose a section").nullable().optional(),
  /** What this class's sheet is out of (2026-12-04); left out, it stays what it was. */
  maxMarks: z.number({ invalid_type_error: MARKS }).int(MARKS).min(1, MARKS).max(1000, MARKS).optional(),
  marks: z
    .array(givenMarksSchema.extend({ studentId: z.string().regex(OBJECT_ID, "Invalid child") }))
    .max(500, "Too many children")
    .superRefine(listedOnce),
});
export type SaveExamMarksInput = z.infer<typeof saveExamMarksSchema>;

/** The chapters of a paper for one class (docs/exams.md > Chapters of a paper): written by the subject's teacher, accepted by the admin. */
export const examChaptersSchema = z.object({
  classId: z.string({ required_error: "Choose the class" }).regex(OBJECT_ID, "Invalid id"),
  /** May be left empty when there is a photo (checked by the service). */
  text: z.string({ invalid_type_error: "Write the syllabus" }).trim().max(MAX_EXAM_CHAPTERS, `Up to ${MAX_EXAM_CHAPTERS} letters`).default(""),
  /** The saved photos that stay; left out (a plain save), they all stay. */
  keep: z.array(z.string().regex(OBJECT_ID, "Invalid id")).max(MAX_CHAPTER_FILES * 2).optional(),
});
export type ExamChaptersInput = z.infer<typeof examChaptersSchema>;
