import type { Types } from "mongoose";
import { EXAM_TYPE_INFO, type ExamType } from "../../exams/constants";
import type { IExamPaper } from "../../exams/models/ExamPaper";
import { linesOfPaper } from "../../exams/services/paperParts";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { MARKSHEET_LIMITS } from "../marksheet.constants";

/**
 * The marks table of a class's marksheet, made from its exam timetable and nothing else (2027-01-01, the owner: "jaisa exam timetable banata hu waise hi
 * marksheet ban jaye"): a column for each exam of the year that has papers for the class, by the day it begins, and a line for each subject of those papers,
 * or the lines a paper is split into. A school sets only the design. An exam that counts 0% in the final result is left off.
 */

/** One box of a line under an exam: what it is out of, a grade only, or null (the exam does not have it). */
export type Box = number | "grade" | null;
export interface TableColumn {
  label: string;
  /** The per cent of this exam that goes into the final total. */
  counts: number;
}
export interface TableSubject {
  name: string;
  parts: { name: string; cells: Box[] }[];
}
export interface MarksheetTable {
  columns: TableColumn[];
  subjects: TableSubject[];
  /** The exam of each column. */
  exams: Types.ObjectId[];
  /** Exams there was no room for. */
  left: string[];
}

export interface TableExam {
  _id: Types.ObjectId;
  name: string;
  type: ExamType;
  startDate: Date;
  counts?: number;
}
export type TablePaper = Pick<IExamPaper, "_id" | "examId" | "subjectId" | "date" | "start" | "maxMarks" | "parts" | "gradeOnly" | "classIds">;
/** How a class's marks of a paper were really given: out of what, and on which lines, when that is not what the paper says. */
export type Given = (paper: TablePaper) => { outOf: number | null; parts: { name: string; max: number | null }[] } | null;

const NO_MAX = 100;
export const countsOf = (exam: { counts?: number | null }): number => exam.counts ?? 100;

/** `papers` are the live ones of the class. */
export function tableOf(exams: readonly TableExam[], papers: readonly TablePaper[], subjectName: ReadonlyMap<string, string>, given: Given = () => null): MarksheetTable {
  const byDay = (a: TableExam, b: TableExam) => a.startDate.getTime() - b.startDate.getTime() || a.name.localeCompare(b.name);
  const written = exams.filter((e) => countsOf(e) > 0 && papers.some((p) => p.examId.equals(e._id)));
  // More exams than a sheet has room for: the full exams stay before the tests.
  const kept = [...written].sort((a, b) => Number(EXAM_TYPE_INFO[b.type].full) - Number(EXAM_TYPE_INFO[a.type].full) || byDay(a, b)).slice(0, MARKSHEET_LIMITS.columns);
  const columns = [...kept].sort(byDay);
  const mine = papers.filter((p) => columns.some((e) => e._id.equals(p.examId)) && subjectName.has(p.subjectId.toString()));

  const first = new Map<string, number>();
  for (const p of mine) {
    const at = p.date.getTime() + (p.start ?? 0) * 60_000;
    first.set(p.subjectId.toString(), Math.min(at, first.get(p.subjectId.toString()) ?? at));
  }
  const nameOf = (id: string) => subjectName.get(id)!;
  const ids = [...first.keys()].sort((a, b) => first.get(a)! - first.get(b)! || nameOf(a).localeCompare(nameOf(b)));

  const subjects = ids.map((id): TableSubject => {
    /** The subject's paper in each column (a class has one paper of a subject in an exam), and its lines; null: none. */
    const inColumn = columns.map((e) => {
      const paper = mine.find((p) => p.examId.equals(e._id) && p.subjectId.toString() === id);
      if (!paper) return null;
      const was = given(paper);
      return { outOf: paper.gradeOnly ? ("grade" as const) : (was?.outOf ?? paper.maxMarks ?? NO_MAX), lines: was && was.parts.length > 0 ? was.parts : linesOfPaper(paper) };
    });
    const names: string[] = [];
    for (const paper of inColumn) for (const line of paper?.lines ?? []) if (!names.some((n) => nameKeyOf(n) === nameKeyOf(line.name))) names.push(line.name);
    if (names.length === 0) return { name: nameOf(id), parts: [{ name: "", cells: inColumn.map((p) => p?.outOf ?? null) }] };
    return {
      name: nameOf(id),
      parts: names.map((name, at) => ({
        name,
        cells: inColumn.map((p): Box => {
          if (!p) return null;
          // An exam that does not split the paper keeps it whole, on the first line.
          if (p.lines.length === 0) return at === 0 ? p.outOf : null;
          const line = p.lines.find((x) => nameKeyOf(x.name) === nameKeyOf(name));
          return line ? (line.max ?? "grade") : null;
        }),
      })),
    };
  });
  return { columns: columns.map((e) => ({ label: e.name, counts: countsOf(e) })), subjects, exams: columns.map((e) => e._id), left: written.filter((e) => !kept.includes(e)).map((e) => e.name) };
}
