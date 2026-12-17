import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ExamMark } from "../models/ExamMark";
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

/**
 * The exams of a child that their parent may read the results of: those published for the class (section) the child sits in now, or for one they were
 * marked in (a child who changed section keeps their marks, so their old class publishing still opens them).
 */
export async function publishedExamIdsOfChild(
  school: Types.ObjectId,
  yearId: Types.ObjectId,
  place: { classId: string; sectionId: string | null } | null | undefined,
  marked: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }[]
): Promise<Set<string>> {
  const units = new Map<string, { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }>();
  if (place) units.set(unitKey(place), { classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null });
  for (const m of marked) units.set(unitKey({ classId: m.classId, sectionId: m.sectionId ?? null }), { classId: m.classId, sectionId: m.sectionId ?? null });
  if (units.size === 0) return new Set();
  const rows = await ExamPublish.find({ tenantId: school, academicYearId: yearId, ...PUBLISHED, $or: [...units.values()].map((u) => ({ classId: u.classId, sectionId: u.sectionId })) })
    .select("examId")
    .lean();
  return new Set(rows.map((r) => r.examId.toString()));
}

/** Whether the child's parent may read this exam's report card: it is published for the class they sit in, or one they were marked in. */
export async function reportIsPublishedFor(
  school: Types.ObjectId,
  yearId: Types.ObjectId,
  examId: Types.ObjectId,
  studentId: Types.ObjectId,
  place: { classId: string; sectionId: string | null } | null | undefined
): Promise<boolean> {
  const marks = await ExamMark.find({ tenantId: school, examId, studentId }).select("classId sectionId").lean();
  return (await publishedExamIdsOfChild(school, yearId, place, marks)).has(examId.toString());
}
