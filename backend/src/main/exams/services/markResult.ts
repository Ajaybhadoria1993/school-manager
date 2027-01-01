import { ApiError } from "../../../utils/ApiError";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { GRADE_OUT_OF, type IGradeRange } from "./grading";
import type { SaveExamMarksInput } from "../schemas/exams.schemas";
import type { Give, MarkLine } from "./marksLines";
import { shortDay } from "./text";
import { isGiven, partsKey, type MarkResult } from "./marksRules";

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
  give: Give;
  /** The subject is given as a grade, and so is each of its lines. */
  gradeOnly: boolean;
}

const notOurs = (grade: string) => ApiError.conflict(`"${grade}" is not one of the school's grades.`, "GRADE_NOT_SET", [{ path: "grade", message: grade }]);

/** One box as the school wants it filled. What is saved already and comes back as it was always stands, whatever the rule is now. */
function allowed(sent: { marks: number | null; grade?: string | null }, was: { marks?: number | null; grade?: string | null } | undefined, give: Give, scale: IGradeRange[]) {
  if (sent.grade) {
    if (was?.grade === sent.grade) return;
    if (give === "marks") throw ApiError.conflict("This subject is given in marks, not a grade.", "GRADE_NOT_ALLOWED");
    if (!scale.some((g) => g.name === sent.grade)) throw notOurs(sent.grade);
  } else if (give === "grades" && sent.marks !== null && was?.marks !== sent.marks) {
    throw ApiError.conflict("This is given as a grade here: choose a grade.", "MARKS_NOT_ALLOWED");
  }
}

const cleared = (): MarkResult => ({ marks: null, absent: false, grade: null, parts: [] });

/**
 * The number a grade counts as: the middle of the school's range for it, of what the box is out of (to the nearest half). The same grade saved
 * again stays the number it was, so a range changed since does not move marks already given.
 */
function countOf(grade: string, max: number, before: { grade?: string | null; marks?: number | null } | undefined, scale: IGradeRange[]): number {
  if (before && before.grade === grade && typeof before.marks === "number") return before.marks;
  const range = scale.find((g) => g.name === grade);
  if (!range) throw notOurs(grade);
  return Math.round((max * (range.from + range.to)) / 100) / 2;
}

/**
 * A subject given as a grade line by line (2027-01-01): said as its grades ("Written A, Oral B"), and kept as the middle of them (a missed line is 0) only to
 * say pass or not. Saved again the same, it stays the number it was.
 */
function gradesTogether(parts: MarkResult["parts"], was: Was | undefined, scale: IGradeRange[]): Pick<MarkResult, "marks" | "grade"> {
  const grade = parts.flatMap((p) => (p.grade ? [`${p.name} ${p.grade}`] : [])).join(", ");
  if (typeof was?.marks === "number" && partsKey(was.parts) === partsKey(parts)) return { marks: was.marks, grade };
  // A grade the school has taken off since counts for nothing here.
  const known = parts.filter((p) => !p.grade || scale.some((g) => g.name === p.grade));
  const counted = known.map((p) => (p.grade ? countOf(p.grade, GRADE_OUT_OF, undefined, scale) : 0));
  return { marks: counted.length === 0 ? (was?.marks ?? 0) : Math.round((counted.reduce((a, b) => a + b, 0) / counted.length) * 2) / 2, grade };
}

/** What is to be kept for a child, from what the screen sent: a number, a grade, or the subject's lines. */
export function resultOf(sent: Sent, was: Was | undefined, sheet: Sheet): MarkResult {
  if (sent.absent) {
    // Nobody is absent on a day that has not come: a line still to be held stays open, the others are Absent.
    if (sheet.lines.some((l) => l.opens) && sheet.lines.some((l) => !l.opens)) {
      return resultOf({ ...sent, absent: false, parts: sheet.lines.map((l) => ({ name: l.name, marks: null, grade: null, absent: !l.opens })) }, was, sheet);
    }
    return { marks: null, absent: true, grade: null, parts: [] };
  }
  // Marks given out of something else are worked out again.
  const sameOutOf = sheet.outOf === sheet.outOfBefore;

  if (sent.parts && sent.parts.length > 0) {
    const byName = new Map(sent.parts.map((p) => [nameKeyOf(p.name), p]));
    const filled = sheet.lines.map((line) => {
      const given = byName.get(nameKeyOf(line.name));
      // A screen from before a line could be Absent says nothing of it: the line stays as it was.
      const stays = given && given.absent === undefined && given.marks === null && !given.grade && was?.parts?.some((o) => o.name === line.name && o.absent);
      return { line, given: stays ? { ...given, absent: true } : given };
    });
    const empty = (p: (typeof filled)[number]["given"]) => !p || !isGiven(p);
    if (filled.every((f) => empty(f.given))) return cleared();
    // Lines held on different days are filled apart: the written now, the oral when its day comes (2027-01-01, the owner).
    const apart = sheet.lines.some((l) => l.date);
    if (!apart && filled.some((f) => empty(f.given))) throw invalid("parts", "Write every line of a child, or leave all of them empty");
    const parts = filled.map(({ line, given }) => {
      const saved = was?.parts?.find((o) => o.name === line.name);
      if (empty(given)) return { name: line.name, max: line.max, marks: null, grade: null };
      const p = given!;
      // One absent in the paper before its oral came (saved before 2027-01-01) is sent back as they are.
      if (line.opens && !(p.absent && was?.absent)) throw ApiError.conflict(`${line.name} is on ${shortDay(line.opens)}: its marks are entered from that day.`, "PAPER_NOT_HELD");
      // Filled on a result that was there already: its own 15 minutes start now.
      const late = was && was.parts?.length ? (saved && isGiven(saved) ? saved.at : new Date()) : null;
      const at = late ? { at: late } : {};
      if (p.absent) return { name: line.name, max: line.max, marks: null, grade: null, absent: true, ...at };
      if (line.max === null) {
        if (!p.grade) throw invalid("parts", `${line.name || "This line"} takes a grade`);
        allowed(p, saved, "grades", sheet.scale);
        return { name: line.name, max: null, marks: null, grade: p.grade, ...at };
      }
      allowed(p, saved, sheet.give, sheet.scale);
      const old = sameOutOf ? saved : undefined;
      const marks = p.grade ? countOf(p.grade, line.max, old, sheet.scale) : p.marks!;
      if (marks > line.max) throw invalid("marks", `${line.name} is out of ${line.max}`);
      return { name: line.name, max: line.max, marks, grade: p.grade, ...at };
    });
    // Away for every line: absent in the paper. The lines are kept only where one was filled later and has minutes of its own.
    if (parts.every((p) => "absent" in p)) return { marks: null, absent: true, grade: null, parts: parts.some((p) => "at" in p && p.at) ? parts : [] };
    if (sheet.gradeOnly && parts.every(isGiven)) return { ...gradesTogether(parts, was, sheet.scale), absent: false, parts };
    // No total while a line waits: an unfinished result counts nowhere.
    return { marks: parts.every(isGiven) ? parts.reduce((total, p) => total + (p.marks ?? 0), 0) : null, absent: false, grade: null, parts };
  }

  allowed(sent, was?.absent ? undefined : was, sheet.give, sheet.scale);
  if (sent.grade) {
    if (sheet.outOf === null) throw NO_MAX_MARKS();
    return { marks: countOf(sent.grade, sheet.outOf, sameOutOf ? was : undefined, sheet.scale), absent: false, grade: sent.grade, parts: [] };
  }
  // A screen that knows numbers only says nothing of a grade: the grade and lines behind a number it sends back unchanged stay.
  if (sent.grade === undefined && sameOutOf && was && !was.absent && sent.marks !== null && was.marks === sent.marks) {
    return { marks: sent.marks, absent: false, grade: was.grade ?? null, parts: (was.parts ?? []).map((p) => ({ name: p.name, max: p.max, marks: p.marks, grade: p.grade, ...(p.absent ? { absent: true } : {}), ...(p.at ? { at: p.at } : {}) })) };
  }
  return { marks: sent.marks, absent: false, grade: null, parts: [] };
}
