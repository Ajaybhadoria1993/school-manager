import { ApiError } from "../../../utils/ApiError";
import type { IExamMarkSheet } from "../models/ExamMarkSheet";

/**
 * When marks can be changed (the owner's rule, 2026-12-08, replacing "entered once and changed once" of 2026-12-06): a child's marks are entered
 * once; changing them, or clearing them, takes the school admin, or a request for that child the admin accepted (docs/requests.md), which allows
 * one change. What a sheet is out of is not changed once marks are entered, except by the school admin. The server keeps the rule so the
 * website and the phone agree.
 */
export const OUT_OF_LOCKED = () =>
  ApiError.conflict("Marks are entered on this sheet, so what it is out of cannot be changed. Ask the school admin.", "MARKS_LOCKED");

/** The saves of a sheet: its record, or one for marks entered before the record. */
export const savesOf = (record: Pick<IExamMarkSheet, "saves"> | null | undefined, hasMarks: boolean) => record?.saves ?? (hasMarks ? 1 : 0);

/** Whether a line sent changes a child's result that is there (a child with no result yet is free to enter). */
export function changesResult(sent: { marks: number | null; absent: boolean }, was: { marks?: number | null; absent?: boolean } | undefined): boolean {
  if (!was) return false;
  const marks = sent.absent ? null : sent.marks;
  return (was.marks ?? null) !== marks || (was.absent ?? false) !== sent.absent;
}

/**
 * Whether a save would change nothing on the sheet (2026-12-08, the owner chose this): every child sent has the same marks and absence it has
 * (a child cleared that had nothing stays nothing), and the sheet is out of the same. Such a save writes nothing.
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
