import { ApiError } from "../../../utils/ApiError";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import type { IGradeRange } from "../models/GradeScale";
import type { SaveExamMarksInput } from "../schemas/exams.schemas";
import type { MarkLine } from "./marksLines";
import type { MarkResult } from "./marksRules";

export const NO_MAX_MARKS = () => ApiError.conflict("Write what this paper is out of, then enter the marks.", "NO_MAX_MARKS");
const invalid = (path: string, message: string) => ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path, message }]);

type Sent = SaveExamMarksInput["marks"][number];
type Was = { marks?: number | null; absent?: boolean; grade?: string | null; parts?: MarkResult["parts"] };

interface Sheet {
  lines: MarkLine[];
  /** What the sheet is out of now, and was before this save. */
  outOf: number | null;
  outOfBefore: number | null;
  scale: IGradeRange[];
}

const cleared = (): MarkResult => ({ marks: null, absent: false, grade: null, parts: [] });

/**
 * The number a grade counts as: the middle of the teacher's own range for it, of what the box is out of (to the nearest half). The same grade saved
 * again stays the number it was, so a range changed since does not move marks already given.
 */
function countOf(grade: string, max: number, before: { grade?: string | null; marks?: number | null } | undefined, scale: IGradeRange[]): number {
  if (before && before.grade === grade && typeof before.marks === "number") return before.marks;
  const range = scale.find((g) => g.name === grade);
  if (!range) throw ApiError.conflict(`Say which marks you count as grade ${grade}.`, "GRADE_NOT_SET", [{ path: "grade", message: grade }]);
  return Math.round((max * (range.from + range.to)) / 100) / 2;
}

/** What is to be kept for a child, from what the screen sent: a number, a grade, or the subject's lines. */
export function resultOf(sent: Sent, was: Was | undefined, sheet: Sheet): MarkResult {
  if (sent.absent) return { marks: null, absent: true, grade: null, parts: [] };
  // Marks given out of something else are worked out again.
  const sameOutOf = sheet.outOf === sheet.outOfBefore;

  if (sent.parts && sent.parts.length > 0) {
    const byName = new Map(sent.parts.map((p) => [nameKeyOf(p.name), p]));
    const filled = sheet.lines.map((line) => ({ line, given: byName.get(nameKeyOf(line.name)) }));
    const empty = (p: (typeof filled)[number]["given"]) => !p || (p.marks === null && !p.grade);
    if (filled.every((f) => empty(f.given))) return cleared();
    if (filled.some((f) => empty(f.given))) throw invalid("parts", "Write every line of a child, or leave all of them empty");
    const parts = filled.map(({ line, given }) => {
      const p = given!;
      if (line.max === null) {
        if (!p.grade) throw invalid("parts", `${line.name || "This line"} takes a grade`);
        return { name: line.name, max: null, marks: null, grade: p.grade };
      }
      const old = sameOutOf ? was?.parts?.find((o) => o.name === line.name) : undefined;
      const marks = p.grade ? countOf(p.grade, line.max, old, sheet.scale) : p.marks!;
      if (marks > line.max) throw invalid("marks", `${line.name} is out of ${line.max}`);
      return { name: line.name, max: line.max, marks, grade: p.grade };
    });
    return { marks: parts.reduce((total, p) => total + (p.marks ?? 0), 0), absent: false, grade: null, parts };
  }

  if (sent.grade) {
    if (sheet.outOf === null) throw NO_MAX_MARKS();
    return { marks: countOf(sent.grade, sheet.outOf, sameOutOf ? was : undefined, sheet.scale), absent: false, grade: sent.grade, parts: [] };
  }
  // A screen that knows numbers only says nothing of a grade: the grade and lines behind a number it sends back unchanged stay.
  if (sent.grade === undefined && sameOutOf && was && !was.absent && sent.marks !== null && was.marks === sent.marks) {
    return { marks: sent.marks, absent: false, grade: was.grade ?? null, parts: (was.parts ?? []).map((p) => ({ name: p.name, max: p.max, marks: p.marks, grade: p.grade })) };
  }
  return { marks: sent.marks, absent: false, grade: null, parts: [] };
}
