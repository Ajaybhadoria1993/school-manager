import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Subject } from "../../subjects/models/Subject";
import { Teacher } from "../../staff/models/Teacher";
import type { ExamFacts } from "../../notifications/services/events";
import { clockToMinutes, minutesToClock } from "../../timetable/time";
import { EXAM_TYPE_INFO, type ExamScope, type ExamType } from "../constants";
import type { AudienceDto } from "./audience";
import { Exam, type IExam } from "../models/Exam";
import type { IExamPaper } from "../models/ExamPaper";
import { ExamChapters } from "../models/ExamChapters";
import { chapterFileInfos, pickFiles, type ChapterFileInfo } from "./chapterFiles";
import { ExamMark } from "../models/ExamMark";
import { examStatus, type ExamStatus } from "./status";
import { clock12 } from "./text";
import { heldPapers, type ExamLocks } from "./held";

/** The shapes that leave the API: ids are strings, days are "2026-09-15", times are "09:00". */

export interface ExamDto {
  id: string;
  name: string;
  type: ExamType;
  typeLabel: string;
  /** A full exam takes over the school day (it has school hours); a test fits into a day that goes on as usual. */
  full: boolean;
  startDate: string;
  endDate: string;
  schoolHours: { start: string; end: string } | null;
  /** Whom it is for (2026-11-26): the whole school, some departments or some classes. */
  scope: ExamScope;
  /** Whom it is for, named, with its classes: on the school's list and an exam's page (not on a class's or a child's reading). */
  audience?: AudienceDto;
  note: string | null;
  /** Minutes before a paper to come, or null. */
  reportBefore: number | null;
  /** The per cent of it that counts in the final result; 0: not on the marksheet. */
  counts: number;
  status: ExamStatus;
  /** False: made inactive (kept, but read by nobody else until it is active again). */
  active: boolean;
  paperCount: number;
  classCount: number;
  /** Nothing in it changes any more (held.ts); on the school's list and an exam's page. */
  closed?: boolean;
  /** Some of its papers are over: it cannot be made inactive. */
  held?: boolean;
}

export interface PaperDto {
  id: string;
  examId: string;
  classIds: string[];
  /** In the school's class order; `order` lets a page put classes from different papers in that order. */
  classes: { id: string; name: string; order: number }[];
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  /** The time to come by for it, or null when the exam gives none. */
  reportTime: string | null;
  durationMinutes: number;
  maxMarks: number | null;
  /** The lines the paper is split into ("Written" 80, "Oral" 20, "Rhymes" a grade: max null); empty: one box (2026-12-23). */
  parts: { name: string; max: number | null; /** Held on this day, not the paper's (2027-01-01). */ date?: string; /** Its own time, not the paper's. */ startTime?: string; endTime?: string }[];
  /** Given as a grade, not in marks (2027-01-01). */
  gradeOnly: boolean;
  topic: string | null;
  /** Who enters this paper's marks when it is set on the paper itself (an oral, a practical); null: the subject's teachers of the class. */
  teacher: { id: string; name: string } | null;
  /** The chapters of the paper accepted for each of its classes (written by the subject's teacher, docs/exams.md > Chapters of a paper). */
  chapters: { classId: string; text: string; files: ChapterFileInfo[] }[];
  /** How many children have a result (marks or absent) in this paper, in all its classes. */
  marked: number;
  /** The name of the holiday that is on this paper's day now (declared after the paper was set), or null. */
  holiday: string | null;
  /** It is over: nobody changes it, its syllabus included, or takes it off (held.ts). */
  closed: boolean;
}

/** From when to when: "09:00" to "12:00". */
export interface TimesDto {
  startTime: string;
  endTime: string;
}
export const timesOf = (t: { start: number; duration: number }): TimesDto => ({ startTime: minutesToClock(t.start), endTime: minutesToClock(t.start + t.duration) });

export interface ExamDetailDto extends ExamDto {
  /** When its classes write, or null while the school has not set it; and the classes that have a time of their own. */
  timing: TimesDto | null;
  classTimings: ({ classId: string } & TimesDto)[];
  papers: PaperDto[];
  /** The papers taken off (inactive): their marks stay, and the school brings one back. Only the school's Exam page reads them. */
  inactivePapers: PaperDto[];
  /** How many children have a result in the exam: what is kept (and hidden) when it is made inactive. */
  markedStudents: number;
  /** The days of the exam the whole school has off (a holiday, a day without classes, the weekly off; Sundays aside): nothing is set on them. */
  holidays: { date: string; name: string }[];
  /** Days only some of the exam's classes have off. */
  classHolidays: { classId: string; date: string; name: string }[];
}

export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const fromDay = (day: string) => new Date(`${day}T00:00:00.000Z`);
export const asId = (id: string | Types.ObjectId) => new Types.ObjectId(String(id));

export const EXAM_NOT_FOUND = () => ApiError.notFound("This exam is not on the school's list any more", "EXAM_NOT_FOUND");
/**
 * What one class's sheet is out of when its teacher wrote their own (2026-12-04), from the rows of that sheet; null while it follows the paper.
 * Every row of a sheet is saved with the same one.
 */
export const ownOutOf = (rows: { outOf?: number | null }[]): number | null => rows.find((r) => r.outOf)?.outOf ?? null;

export const PAPER_NOT_FOUND =() => ApiError.notFound("This paper is not in the exam any more", "PAPER_NOT_FOUND");
export const PAPER_INACTIVE = () => ApiError.conflict("This paper is taken off. Bring it back first.", "PAPER_INACTIVE");
/** What lets a teacher who is also on the staff (a Coordinator who takes a class) see and mark every class's exams: their role's exams.manage. */
export const EXAMS_SCHOOL_WIDE: readonly string[] = ["exams.manage"];

export interface Counts {
  papers: number;
  classes: Set<string>;
}

/** The time to come by for what starts at `start` (minutes after midnight), when the exam says how long before; never before midnight. */
export const reportTimeOf = (start: number, before: number | null | undefined): string | null => (before ? minutesToClock(Math.max(0, start - before)) : null);

export const toExamDto = (e: IExam, counts: Counts | undefined, today: string, audience?: AudienceDto, locks?: ExamLocks): ExamDto => {
  const startDate = toDay(e.startDate);
  const endDate = toDay(e.endDate);
  return {
    id: e._id.toString(),
    name: e.name,
    type: e.type,
    typeLabel: EXAM_TYPE_INFO[e.type].label,
    full: EXAM_TYPE_INFO[e.type].full,
    startDate,
    endDate,
    schoolHours: e.schoolStart !== null && e.schoolEnd !== null ? { start: minutesToClock(e.schoolStart), end: minutesToClock(e.schoolEnd) } : null,
    scope: e.scope ?? "school",
    ...(audience ? { audience } : {}),
    note: e.note ?? null,
    reportBefore: e.reportBefore ?? null,
    counts: e.counts ?? 100,
    status: examStatus(startDate, endDate, today),
    active: !e.inactiveAt,
    paperCount: counts?.papers ?? 0,
    classCount: counts?.classes.size ?? 0,
    ...(locks ?? {}),
  };
};

/** How many papers and how many different classes an exam has. */
export function countPapers(papers: Pick<IExamPaper, "examId" | "classIds">[]): Map<string, Counts> {
  const counts = new Map<string, Counts>();
  for (const p of papers) {
    const entry = counts.get(p.examId.toString()) ?? { papers: 0, classes: new Set<string>() };
    entry.papers += 1;
    for (const id of p.classIds) entry.classes.add(id.toString());
    counts.set(p.examId.toString(), entry);
  }
  return counts;
}

/** How many children have a result in each of these papers (one read, grouped by paper). */
export async function markedCounts(school: Types.ObjectId, paperIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (paperIds.length === 0) return new Map();
  const rows = await ExamMark.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { tenantId: school, paperId: { $in: paperIds } } }, { $group: { _id: "$paperId", n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [r._id.toString(), r.n]));
}

/** Papers as they leave the API, in date and time order, with their classes (in the school's class order) and subject named. */
export async function describePapers(tenantId: string | Types.ObjectId, papers: IExamPaper[]): Promise<PaperDto[]> {
  if (papers.length === 0) return [];
  const school = asId(tenantId);
  const [classes, subjects, marked, exams, accepted, markers, over] = await Promise.all([
    SchoolClass.find({ tenantId: school, _id: { $in: papers.flatMap((p) => p.classIds) } }).select("name order").lean(),
    Subject.find({ tenantId: school, _id: { $in: papers.map((p) => p.subjectId) } }).select("name").lean(),
    markedCounts(school, papers.map((p) => p._id)),
    Exam.find({ tenantId: school, _id: { $in: papers.map((p) => p.examId) } }).select("reportBefore").lean(),
    ExamChapters.find({ tenantId: school, paperId: { $in: papers.map((p) => p._id) }, approved: { $ne: null } }).select("paperId classId approved.text approved.files").lean(),
    Teacher.find({ tenantId: school, _id: { $in: papers.flatMap((p) => (p.teacherId ? [p.teacherId] : [])) } }).select("name").lean(),
    heldPapers(school, papers),
  ]);
  const markerName = new Map(markers.map((t) => [t._id.toString(), t.name]));
  const reportBefore = new Map(exams.map((e) => [e._id.toString(), e.reportBefore ?? null]));
  const photos = await chapterFileInfos(school, accepted.flatMap((c) => c.approved!.files ?? []));
  const classOf = new Map(classes.map((c) => [c._id.toString(), c]));
  const subjectName = new Map(subjects.map((s) => [s._id.toString(), s.name]));
  return papers
    .map((p) => ({
      id: p._id.toString(),
      examId: p.examId.toString(),
      classIds: p.classIds.map((c) => c.toString()),
      classes: p.classIds
        .map((c) => classOf.get(c.toString()))
        .filter((c): c is NonNullable<typeof c> => !!c)
        .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
        .map((c) => ({ id: c._id.toString(), name: c.name, order: c.order })),
      subject: { id: p.subjectId.toString(), name: subjectName.get(p.subjectId.toString()) ?? "A subject" },
      date: toDay(p.date),
      startTime: minutesToClock(p.start),
      endTime: minutesToClock(p.start + p.duration),
      reportTime: reportTimeOf(p.start, reportBefore.get(p.examId.toString())),
      durationMinutes: p.duration,
      maxMarks: p.maxMarks ?? null,
      parts: (p.parts ?? []).map((x) => ({ name: x.name, max: x.max ?? null, ...(x.date && toDay(x.date) !== toDay(p.date) ? { date: toDay(x.date) } : {}), ...(x.start != null && x.duration != null ? timesOf({ start: x.start, duration: x.duration }) : {}) })),
      gradeOnly: !!p.gradeOnly,
      topic: p.topic ?? null,
      teacher: p.teacherId ? { id: p.teacherId.toString(), name: markerName.get(p.teacherId.toString()) ?? "A teacher" } : null,
      chapters: accepted.filter((c) => c.paperId.equals(p._id)).map((c) => ({ classId: c.classId.toString(), text: c.approved!.text, files: pickFiles(photos, c.approved!.files) })),
      marked: marked.get(p._id.toString()) ?? 0,
      holiday: null,
      closed: over.has(p._id.toString()),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.subject.name.localeCompare(b.subject.name));
}

/** An exam as the bell words it: its name, its days, "School 8:00 AM to 12:30 PM" when it keeps school hours and how long before to come. */
export const factsOf = (e: Pick<ExamDto, "id" | "name" | "startDate" | "endDate" | "schoolHours" | "reportBefore">): ExamFacts => {
  const hours = [
    e.schoolHours ? `School ${clock12(clockToMinutes(e.schoolHours.start) ?? 0)} to ${clock12(clockToMinutes(e.schoolHours.end) ?? 0)}` : null,
    e.reportBefore ? `Come ${e.reportBefore} minutes before the exam` : null,
  ].filter((line): line is string => line !== null);
  return { id: e.id, name: e.name, startDate: e.startDate, endDate: e.endDate, hours: hours.length > 0 ? hours.join(" · ") : null };
};
