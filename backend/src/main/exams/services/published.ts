import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ExamMark, type IExamMark } from "../models/ExamMark";
import { ExamPublish, type IExamPublish } from "../models/ExamPublish";
import type { ClassResultDto } from "./results.service";

/**
 * What is published to parents (2026-12-17, the owner: "marks publish ke baad hi dikhao, class teacher publish karega tab"). The rule lives here and
 * nowhere else: the parent's exams page, their report card and the marks bell all ask it.
 */

/** Who published and when. */
export interface PublishedDto {
  at: string;
  by: string;
}

/** Where a class's report cards stand, for the class teacher (and the school). */
export interface ReportStateDto {
  /** Every child has a result in every paper: the report cards are complete and can be published. */
  ready: boolean;
  /** The papers that still miss children's results, in the order they are written, with how many children are left. */
  waiting: { subject: string; left: number }[];
  /** The caller may publish and take back (the class teacher or the school), not only read. */
  canPublish: boolean;
  published: PublishedDto | null;
}

export const REPORT_NOT_PUBLISHED = () => ApiError.conflict("The report card has not been published yet.", "REPORT_NOT_PUBLISHED");

/** The filter of a record that is published now. */
export const PUBLISHED = { withdrawnAt: null } as const;

/** The papers of a class's result that miss results, as subject and children left. A child's absence is a result. */
export function waitingOf(result: Pick<ClassResultDto, "papers" | "students">): { subject: string; left: number }[] {
  return result.papers.flatMap((p) => (p.marked >= result.students.length ? [] : [{ subject: p.subject.name, left: result.students.length - p.marked }]));
}

/** "English (2 children), Mathematics (1 child)". */
export const waitingWords = (waiting: { subject: string; left: number }[]) => waiting.map((w) => `${w.subject} (${w.left} ${w.left === 1 ? "child" : "children"})`).join(", ");

export const publishedOf = (record: Pick<IExamPublish, "publishedAt" | "publishedBy" | "withdrawnAt"> | null | undefined): PublishedDto | null =>
  record && !record.withdrawnAt ? { at: record.publishedAt.toISOString(), by: record.publishedBy.name } : null;

export function stateOf(result: Pick<ClassResultDto, "papers" | "students">, record: IExamPublish | null | undefined, canPublish: boolean): ReportStateDto {
  const waiting = waitingOf(result);
  return { ready: result.papers.length > 0 && result.students.length > 0 && waiting.length === 0, waiting, canPublish, published: publishedOf(record) };
}

/** The classes (sections) of an exam that are published now, as "classId:sectionId" keys. */
export const unitKey = (u: { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }) => `${u.classId.toString()}:${u.sectionId?.toString() ?? ""}`;

/** One result of a child, as far as the publishing rule cares: which exam, and the class (section) it was written in. */
export type MarkPlace = Pick<IExamMark, "examId" | "classId"> & { sectionId?: Types.ObjectId | null };

/** What a parent may read of a child's results (2026-12-18, code review): a result is theirs to see only when the class (section) it was WRITTEN in is published. */
export interface PublishedForChild {
  /** The exams published for the class the child sits in now, or one they were marked in: the exam shows as published, with its summary. */
  exams: Set<string>;
  /** Whether this result may be read. A child who moved keeps what was written in an old class once THAT class is published, never before. */
  shows: (mark: MarkPlace) => boolean;
}

const markKey = (m: MarkPlace) => `${m.examId.toString()}:${unitKey({ classId: m.classId, sectionId: m.sectionId ?? null })}`;

/**
 * What a parent may read of a child's results: the exams published for the class (section) the child sits in now or one they were marked in, and, result by
 * result, only those written in a published class. (Before 2026-12-18 an exam published for the new class opened every result of the child's, even those
 * written in an old class that was never published.)
 */
export async function publishedForChild(
  school: Types.ObjectId,
  yearId: Types.ObjectId,
  place: { classId: string; sectionId: string | null } | null | undefined,
  marked: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }[]
): Promise<PublishedForChild> {
  const units = new Map<string, { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }>();
  if (place) units.set(unitKey(place), { classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null });
  for (const m of marked) units.set(unitKey({ classId: m.classId, sectionId: m.sectionId ?? null }), { classId: m.classId, sectionId: m.sectionId ?? null });
  if (units.size === 0) return { exams: new Set(), shows: () => false };
  const rows = await ExamPublish.find({ tenantId: school, academicYearId: yearId, ...PUBLISHED, $or: [...units.values()].map((u) => ({ classId: u.classId, sectionId: u.sectionId })) })
    .select("examId classId sectionId")
    .lean();
  const written = new Set(rows.map((r) => markKey(r)));
  return { exams: new Set(rows.map((r) => r.examId.toString())), shows: (mark) => written.has(markKey(mark)) };
}

/**
 * The report card of a child may be read when the exam is published for the class they sit in, or one they were marked in; answers which results it may show
 * (see PublishedForChild.shows), or null while it may not be read at all.
 */
export async function publishedReportOf(
  school: Types.ObjectId,
  yearId: Types.ObjectId,
  examId: Types.ObjectId,
  studentId: Types.ObjectId,
  place: { classId: string; sectionId: string | null } | null | undefined
): Promise<PublishedForChild["shows"] | null> {
  const marks = await ExamMark.find({ tenantId: school, examId, studentId }).select("classId sectionId").lean();
  const published = await publishedForChild(school, yearId, place, marks);
  return published.exams.has(examId.toString()) ? published.shows : null;
}
