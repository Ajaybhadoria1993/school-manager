import { ApiError } from "../../../utils/ApiError";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import type { IExamMarkSheet } from "../models/ExamMarkSheet";

/**
 * When a marks sheet can be changed (the owner's rule, 2026-12-06): a teacher enters a class's marks of a paper once and may change them once;
 * then it is locked for teachers. The school (admin, principal) is not held to it: it is the one that mends a mistake. The server keeps the
 * rule so the website and the phone agree.
 */
export const EDITS_ALLOWED = 1;

export const MARKS_LOCKED = () => ApiError.conflict("These marks were entered and changed once already, so they cannot be changed again. Ask the school to correct them.", "MARKS_LOCKED");

export const isLimited = (role: string) => !FULL_ACCESS_ROLES.includes(role);

/**
 * `saves` is how many times the sheet was saved. For one held to the rule: `editsLeft` is the changes still allowed (with nothing saved yet,
 * what is left after the first save, which is free) and `locked` is no change left on a sheet that was saved.
 */
export function rulesOf(role: string, saves: number) {
  const limited = isLimited(role);
  const editsLeft = Math.max(0, EDITS_ALLOWED - Math.max(0, saves - 1));
  return { limited, editsLeft, locked: limited && saves > 0 && editsLeft === 0 };
}

/** The saves of a sheet: its record, or one for marks entered before the rule. */
export const savesOf = (record: Pick<IExamMarkSheet, "saves"> | null | undefined, hasMarks: boolean) => record?.saves ?? (hasMarks ? 1 : 0);

/**
 * Whether a save would change nothing on the sheet (2026-12-08, the owner chose this): every child sent has the same marks and absence it has
 * (a child cleared that had nothing stays nothing), and the sheet is out of the same. Such a save is not counted as the teacher's change.
 */
export function changesNothing(
  sent: readonly { studentId: string; marks: number | null; absent: boolean }[],
  rows: readonly { studentId: { toString(): string }; marks?: number | null; absent?: boolean }[],
  sameOutOf: boolean
): boolean {
  if (!sameOutOf) return false;
  const has = new Map(rows.map((r) => [r.studentId.toString(), r]));
  // A child named twice counts by the last line, as the save does.
  const last = [...new Map(sent.map((m) => [m.studentId, m])).values()];
  return last.every((m) => {
    const was = has.get(m.studentId);
    const marks = m.absent ? null : m.marks;
    if (!m.absent && marks === null) return !was;
    return !!was && (was.marks ?? null) === marks && (was.absent ?? false) === m.absent;
  });
}
