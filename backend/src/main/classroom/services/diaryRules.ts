import { ApiError } from "../../../utils/ApiError";
import { todayInIndia } from "../../students/schemas/students.schemas";
import type { IDiaryEntry } from "../models/ClassWork";

/**
 * When a diary can be changed (the owner's rule, 2026-12-06). The server keeps it, so the website and the phone agree:
 * - a day gone by: written once, then it stays as it was written;
 * - today: written, then changed up to `EDITS_TODAY` times before the day ends (at midnight it becomes a day gone by).
 */
export const EDITS_TODAY = 2;

export const DIARY_LOCKED = () => ApiError.conflict("This class work and homework was saved before and cannot be changed any more.", "DIARY_LOCKED");

/**
 * How many more saves may change the day's entry: `editsLeft`, and whether it is `locked` (written, and no change left).
 * Without an entry yet it is what is left after the first save, which is always allowed.
 */
export function editsOf(date: string, entry: Pick<IDiaryEntry, "editCount"> | null | undefined, today = todayInIndia()) {
  const allowed = date === today ? EDITS_TODAY : 0;
  const editsLeft = Math.max(0, allowed - (entry?.editCount ?? 0));
  return { editsLeft, locked: !!entry && editsLeft === 0 };
}

/** The diary of a subject as the reads show it: the words, who wrote them, and when (first written, last changed). */
export function entryDto(e: IDiaryEntry, files: unknown[]) {
  return {
    taught: e.taught,
    homework: e.homework,
    chapterId: e.chapterId?.toString() ?? null,
    writtenBy: { name: e.writtenBy.name, role: e.writtenBy.role },
    writtenAt: e.createdAt.toISOString(),
    editedAt: e.updatedAt.toISOString(),
    files,
  };
}
