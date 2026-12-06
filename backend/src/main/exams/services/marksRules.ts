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
