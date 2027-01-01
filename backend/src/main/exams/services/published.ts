import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { RUNNER_ROLES } from "../../classroom/services/access";
import type { Caller } from "../../classroom/services/leave.service";
import { ExamMark, type IExamMark } from "../models/ExamMark";
import { ExamPublish, type IExamPublish } from "../models/ExamPublish";
import { ExamRelease } from "../models/ExamRelease";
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
  /** The class's subjects with no paper in the exam, said before publishing (nothing is refused for them); left out when there is none. */
  noPaper?: string[];
  /** The caller may publish (the class teacher or the school), not only read. */
  canPublish: boolean;
  /**
   * The caller may take the class back now. Until the school has sent a child the class teacher may; once parents see a result only the school, or whoever it gave
   * exams.release, takes it from them (2027-01-01, the owner).
   */
  canTakeBack: boolean;
  published: PublishedDto | null;
  /**
   * Since 2026-12-22 a published class is seen by the parents child by child, as the school sends each one: how many children were sent, of how many in the class.
   * null for a class that is not published, and for one published before (every parent sees it).
   */
  sent: { count: number; of: number } | null;
}

export const REPORT_NOT_PUBLISHED = () => ApiError.conflict("The report card has not been published yet.", "REPORT_NOT_PUBLISHED");

/** The filter of a record that is published now. */
export const PUBLISHED = { withdrawnAt: null } as const;

/** The papers of a class's result that miss results, as subject and children left. A child's absence is a result. */
export function waitingOf(result: Pick<ClassResultDto, "papers">): { subject: string; left: number }[] {
  return result.papers.flatMap((p) => (p.marked >= p.takers ? [] : [{ subject: p.subject.name, left: p.takers - p.marked }]));
}

/** "English (2 children), Mathematics (1 child)". */
export const waitingWords = (waiting: { subject: string; left: number }[]) => waiting.map((w) => `${w.subject} (${w.left} ${w.left === 1 ? "child" : "children"})`).join(", ");

export const publishedOf = (record: Pick<IExamPublish, "publishedAt" | "publishedBy" | "withdrawnAt"> | null | undefined): PublishedDto | null =>
  record && !record.withdrawnAt ? { at: record.publishedAt.toISOString(), by: record.publishedBy.name } : null;

/** Who sends results to the parents, and so takes them back from them: the school, and whoever it gave exams.release. */
export const sendsResults = (caller: Pick<Caller, "role" | "schoolPermissions">): boolean => RUNNER_ROLES.includes(caller.role) || (caller.schoolPermissions ?? []).includes("exams.release");

/**
 * A teacher's change of a mark takes the child's result back from the parents, until the school has looked at it and sends it again (2027-01-01, the owner), unless it is
 * the mark of a request the school accepted, which it has seen. Called before the mark is written, so no parent reads a mark the school has not checked. Answers the children
 * taken back; nobody for a class published before children were sent one by one.
 */
export async function takeBackChanged(school: Types.ObjectId, examId: Types.ObjectId, studentIds: string[]): Promise<string[]> {
  if (studentIds.length === 0) return [];
  const live = { tenantId: school, examId, studentId: { $in: studentIds.map((id) => new Types.ObjectId(id)) }, withdrawnAt: null };
  const rows = await ExamRelease.find(live).select("studentId").lean();
  if (rows.length === 0) return [];
  const now = new Date();
  await ExamRelease.updateMany(live, { $set: { withdrawnAt: now, marksChangedAt: now, notifiedAt: null } });
  return rows.map((r) => r.studentId.toString());
}

/** Whether any parent sees this published class: a child of it was sent, or it was published before children were sent one by one. */
export const seenByParents = (record: Pick<IExamPublish, "withdrawnAt" | "byChild"> | null | undefined, sent: number): boolean => !!record && !record.withdrawnAt && (!record.byChild || sent > 0);

/** `sends`: the caller sends results to the parents (the school, or whoever has exams.release). */
export function stateOf(result: Pick<ClassResultDto, "papers" | "students" | "noPaper">, record: IExamPublish | null | undefined, canPublish: boolean, sent = 0, sends = false): ReportStateDto {
  const waiting = waitingOf(result);
  const published = publishedOf(record);
  return {
    ready: result.papers.length > 0 && result.students.length > 0 && waiting.length === 0,
    waiting,
    ...(result.noPaper ? { noPaper: result.noPaper } : {}),
    canPublish,
    canTakeBack: canPublish && published !== null && (sends || !seenByParents(record, sent)),
    published,
    sent: published && record?.byChild ? { count: sent, of: result.students.length } : null,
  };
}

/** How many children of each class (section) of an exam were sent home, as "classId:sectionId" keys. */
export async function sentCounts(school: Types.ObjectId, examId: Types.ObjectId): Promise<Map<string, number>> {
  const rows = await ExamRelease.find({ tenantId: school, examId, withdrawnAt: null }).select("classId sectionId").lean();
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(unitKey(r), (counts.get(unitKey(r)) ?? 0) + 1);
  return counts;
}

/** The classes (sections) of an exam that are published now, as "classId:sectionId" keys. */
export const unitKey = (u: { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }) => `${u.classId.toString()}:${u.sectionId?.toString() ?? ""}`;

/**
 * Whether the marks of a class (section) in this exam are shut for their teachers (2027-01-01, the owner: after Publish the school checks the results and sends them, so
 * a mark must not change behind it): from Publish until the class is taken back there are no 15 minutes, and a change takes an accepted request.
 */
export async function shutIn(school: Types.ObjectId, examId: Types.ObjectId): Promise<(u: { classId: Types.ObjectId | string; sectionId?: Types.ObjectId | string | null }) => boolean> {
  const rows = await ExamPublish.find({ tenantId: school, examId, ...PUBLISHED }).select("classId sectionId").lean();
  const shut = new Set(rows.map((r) => unitKey(r)));
  return (u) => shut.has(unitKey({ classId: u.classId, sectionId: u.sectionId ?? null }));
}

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
  marked: { classId: Types.ObjectId; sectionId?: Types.ObjectId | null }[],
  studentId: Types.ObjectId
): Promise<PublishedForChild> {
  const units = new Map<string, { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }>();
  if (place) units.set(unitKey(place), { classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null });
  for (const m of marked) units.set(unitKey({ classId: m.classId, sectionId: m.sectionId ?? null }), { classId: m.classId, sectionId: m.sectionId ?? null });
  if (units.size === 0) return { exams: new Set(), shows: () => false };
  const published = await ExamPublish.find({ tenantId: school, academicYearId: yearId, ...PUBLISHED, $or: [...units.values()].map((u) => ({ classId: u.classId, sectionId: u.sectionId })) })
    .select("examId classId sectionId byChild")
    .lean();
  // A class published by the new rule is read only by the children the school sent (a record from before it shows the class to every parent).
  const gated = published.filter((r) => r.byChild);
  const sent = gated.length === 0 ? [] : await ExamRelease.find({ tenantId: school, studentId, withdrawnAt: null, examId: { $in: gated.map((r) => r.examId) } }).select("examId").lean();
  const sentExams = new Set(sent.map((r) => r.examId.toString()));
  const rows = published.filter((r) => !r.byChild || sentExams.has(r.examId.toString()));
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
  const published = await publishedForChild(school, yearId, place, marks, studentId);
  return published.exams.has(examId.toString()) ? published.shows : null;
}
