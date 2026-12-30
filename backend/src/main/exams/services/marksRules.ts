import { ApiError } from "../../../utils/ApiError";
import type { IExamMarkSheet } from "../models/ExamMarkSheet";

/**
 * When marks can be changed (the owner's rule, 2026-12-08, replacing "entered once and changed once" of 2026-12-06): a child's marks are entered
 * once, and whoever entered them may put them right for 15 minutes (2026-12-29); then changing them, or clearing them, takes the school admin, or a request for that child the admin accepted (docs/requests.md), which allows
 * one change. What a sheet is out of follows its marks: open while all of them are inside those minutes, then only the school admin's. The server keeps the rule so the
 * website and the phone agree.
 */
export const OUT_OF_LOCKED = () =>
  ApiError.conflict("Marks are entered on this sheet, so what it is out of cannot be changed. Ask the school admin.", "MARKS_LOCKED");

/** The saves of a sheet: its record, or one for marks entered before the record. */
export const savesOf = (record: Pick<IExamMarkSheet, "saves"> | null | undefined, hasMarks: boolean) => record?.saves ?? (hasMarks ? 1 : 0);

/** What is kept for a child: marks or absence, and the grades and lines they were given as. */
export interface MarkResult {
  marks: number | null;
  absent: boolean;
  grade: string | null;
  parts: { name: string; max: number | null; marks: number | null; grade: string | null }[];
}
type Kept = { marks?: number | null; absent?: boolean; grade?: string | null; parts?: MarkResult["parts"] };

const partsKey = (parts: MarkResult["parts"] | undefined) => (parts ?? []).map((p) => `${p.name}=${p.marks ?? ""}/${p.grade ?? ""}`).join("|");
const sameResult = (next: MarkResult, was: Kept) =>
  (was.marks ?? null) === next.marks && (was.absent ?? false) === next.absent && (was.grade ?? null) === next.grade && partsKey(was.parts) === partsKey(next.parts);
const cleared = (r: MarkResult) => !r.absent && r.marks === null && r.parts.length === 0;

/** Whether a line sent changes a child's result that is there (a child with no result yet is free to enter). */
export function changesResult(next: MarkResult, was: Kept | undefined): boolean {
  return !!was && !sameResult(next, was);
}

/**
 * Whether a save would change nothing on the sheet (2026-12-08, the owner chose this): every child sent has the same marks and absence it has
 * (a child cleared that had nothing stays nothing), and the sheet is out of the same. Such a save writes nothing.
 */
export function changesNothing(
  given: readonly (MarkResult & { studentId: string })[],
  rows: readonly (Kept & { studentId: { toString(): string } })[],
  sameOutOf: boolean
): boolean {
  if (!sameOutOf) return false;
  const has = new Map(rows.map((r) => [r.studentId.toString(), r]));
  return given.every((m) => {
    const was = has.get(m.studentId);
    return cleared(m) ? !was : !!was && sameResult(m, was);
  });
}
