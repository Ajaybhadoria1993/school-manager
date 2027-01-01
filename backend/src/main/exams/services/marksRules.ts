import { ApiError } from "../../../utils/ApiError";
import type { IExamMarkSheet } from "../models/ExamMarkSheet";

/**
 * When marks can be changed (the owner's rule, 2026-12-08, replacing "entered once and changed once" of 2026-12-06): a child's marks are entered
 * once, and whoever entered them may put them right for 15 minutes (2026-12-29); then changing them, or clearing them, takes the school admin, or a request for that child the admin accepted (docs/requests.md), which allows
 * one change. Publishing the class ends the 15 minutes (2027-01-01, `shutIn`). What a sheet is out of follows its marks: open while all of them are inside those minutes, then only the school admin's. The server keeps the rule so the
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
  parts: { name: string; max: number | null; marks: number | null; grade: string | null; absent?: boolean; at?: Date | null }[];
}
type Kept = { marks?: number | null; absent?: boolean; grade?: string | null; parts?: MarkResult["parts"] };

export const partsKey = (parts: MarkResult["parts"] | undefined) => (parts ?? []).map((p) => `${p.name}=${p.absent ? "absent" : `${p.marks ?? ""}/${p.grade ?? ""}`}`).join("|");
const sameResult = (next: MarkResult, was: Kept) =>
  (next.absent && !!was.absent) ||
  ((was.marks ?? null) === next.marks && (was.absent ?? false) === next.absent && (was.grade ?? null) === next.grade && partsKey(was.parts) === partsKey(next.parts));
const cleared = (r: MarkResult) => !r.absent && r.marks === null && r.parts.length === 0;

/** A result that is there in full: marks or an absence. One whose oral still waits for its day is not. */
export const isDone = (r: { marks?: number | null; absent?: boolean }) => !!r.absent || (r.marks ?? null) !== null;

/** A box of a line with something in it: marks, a grade, or Absent. */
export const isGiven = (p: { marks?: number | null; grade?: string | null; absent?: boolean | null }) => !!p.absent || (p.marks ?? null) !== null || !!p.grade;

/** What the total of a child's lines does not say. */
export interface LineNotes {
  /** The lines the child was away for while the others were given ("Oral"); none for a child absent in the whole paper, which `absent` says. */
  absentIn?: string[];
  /** The lines given as a grade beside others in marks, with the grade ("Oral A"). A subject given only as grades says them as its grade. */
  gradesIn?: string[];
}
export const lineNotes = (r: { absent?: boolean; parts?: { name: string; max?: number | null; grade?: string | null; absent?: boolean | null }[] | null }): LineNotes => {
  const parts = r.absent ? [] : (r.parts ?? []);
  const absentIn = parts.flatMap((p) => (p.absent ? [p.name] : []));
  const gradesIn = parts.some((p) => (p.max ?? null) !== null) ? parts.flatMap((p) => ((p.max ?? null) === null && p.grade ? [`${p.name} ${p.grade}`] : [])) : [];
  return { ...(absentIn.length > 0 ? { absentIn } : {}), ...(gradesIn.length > 0 ? { gradesIn } : {}) };
};
type Line = MarkResult["parts"][number];

/**
 * Whether a line in the result would be changed that the caller may not change any more. Filling a line that was empty is no change (2027-01-01: the oral comes days
 * after the written, whose marks are locked by then), and one filled late has its own 15 minutes (`mine`).
 */
export function changesLocked(next: MarkResult, was: Kept, mine: (line: Line) => boolean): boolean {
  if (!was.parts?.length) return true;
  return was.parts.some((p) => {
    // Away for the whole paper is away for each of its lines.
    const now = next.absent ? { ...p, absent: true } : next.parts.find((x) => x.name === p.name);
    return isGiven(p) && partsKey([p]) !== partsKey(now ? [now] : []) && !mine(p);
  });
}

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
