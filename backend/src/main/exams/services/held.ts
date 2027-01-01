import type { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { ExamMark } from "../models/ExamMark";
import type { IExam } from "../models/Exam";
import type { IExamPaper } from "../models/ExamPaper";
import { dayPassed, daysOffBetween } from "./holidays";
import { datedParts } from "./paperParts";

/**
 * What has been written is not changed any more, by anybody, the school admin too (2026-12-31, the owner: "ek baar exam ho jaye, date nikal jaye, to
 * na syllabus change kar sakte na timetable, chahe admin ho"): a paper from the day after its own, an exam from the day after its last. The marks,
 * the remarks and the report cards are of what was written, so they go on.
 *
 * A paper whose day turned into a holiday was never written: it can still be moved, unless marks are in it. Only a holiday or a day without classes
 * counts, both of that very day; a change of the week's timings (Saturday off from now on) must not open old papers again.
 */
export const PAPER_OVER = () => ApiError.conflict("This paper is over, so it cannot be changed.", "PAPER_OVER");
export const EXAM_OVER = () => ApiError.conflict("This exam is over, so it cannot be changed.", "EXAM_OVER");

/** The days off that a paper is lost to. */
const LOST: readonly string[] = ["holiday", "no_classes"];

type PaperDay = Pick<IExamPaper, "_id" | "date" | "classIds">;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** The ids of those of these papers that are over: their day has passed, and they were written on it. */
export async function heldPapers(school: Types.ObjectId, papers: PaperDay[]): Promise<Set<string>> {
  const past = papers.filter((p) => dayPassed(dayOf(p.date)));
  if (past.length === 0) return new Set();
  const days = past.map((p) => dayOf(p.date)).sort();
  const off = await daysOffBetween(school.toString(), days[0], days[days.length - 1]);
  const lost = past.filter((p) => p.classIds.some((c) => LOST.includes(off(dayOf(p.date), c.toString())?.kind ?? "")));
  const marked = lost.length > 0 ? new Set((await ExamMark.distinct("paperId", { tenantId: school, paperId: { $in: lost.map((p) => p._id) } })).map(String)) : new Set<string>();
  const waiting = new Set(lost.map((p) => p._id.toString()).filter((id) => !marked.has(id)));
  return new Set(past.map((p) => p._id.toString()).filter((id) => !waiting.has(id)));
}

/** The names of a paper's lines with their own day that have been held: that day has passed, and school was on. Like a paper that is over, they stay as they are. */
export async function heldParts(school: Types.ObjectId, paper: Pick<IExamPaper, "date" | "parts" | "classIds">): Promise<Set<string>> {
  const past = datedParts(paper).filter((p) => dayPassed(p.date));
  if (past.length === 0) return new Set();
  const days = past.map((p) => p.date).sort();
  const off = await daysOffBetween(school.toString(), days[0], days[days.length - 1]);
  return new Set(past.filter((p) => !paper.classIds.some((c) => LOST.includes(off(p.date, c.toString())?.kind ?? ""))).map((p) => p.name));
}

export interface ExamLocks {
  /** Some of its papers are over: the exam cannot be made inactive. */
  held: boolean;
  /** It is over: nothing in it changes. Not while a paper lost to a holiday waits for a new day, nor when nothing was written in it. */
  closed: boolean;
}

/** The locks of an exam from its papers (the live ones) and which of them are over. */
export function locksOf(exam: Pick<IExam, "endDate">, papers: PaperDay[], over: Set<string>): ExamLocks {
  const held = papers.some((p) => over.has(p._id.toString()));
  const waiting = papers.some((p) => dayPassed(dayOf(p.date)) && !over.has(p._id.toString()));
  return { held, closed: held && !waiting && dayPassed(dayOf(exam.endDate)) };
}
