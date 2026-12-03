import { MAX_CHAPTERS } from "../constants/classwork";
import type { ChapterDraft, ChapterSource } from "../types";
import { clock12 } from "./exams";

/** The query of a class chosen in the filter, written "classId:sectionId" ("classId:none" for a class without sections). */
export const classKey = (c: { classId: string; sectionId: string | null }) => `${c.classId}:${c.sectionId ?? "none"}`;
/** The key of one subject of one class (a row of a day's class work). */
export const subjectKey = (c: { classId: string; sectionId: string | null; subjectId: string }) => `${classKey(c)}:${c.subjectId}`;

/** A subject's periods of a day as stretches of the clock: periods that follow each other are one (a Mother teacher's day is one subject). */
export function joinedTimes(times: { start: string; end: string }[]) {
  const out: { start: string; end: string }[] = [];
  for (const t of [...times].sort((a, b) => a.start.localeCompare(b.start))) {
    const last = out.at(-1);
    if (last && last.end === t.start) last.end = t.end;
    else out.push({ ...t });
  }
  return out;
}

/**
 * The chapters of another list added after the ones in the window: a name already there (whatever its capitals) is not added again, rows
 * still wholly empty make way, and the list stops at the most a subject has.
 */
export function copyChapters(rows: ChapterDraft[], source: ChapterSource["chapters"]): ChapterDraft[] {
  const kept = rows.filter((r) => r.id || r.name.trim() || r.plannedOn || r.done);
  const names = new Set(kept.map((r) => r.name.trim().toLowerCase()));
  let key = rows.reduce((top, r) => Math.max(top, r.key + 1), 0);
  const added: ChapterDraft[] = [];
  for (const chapter of source) {
    const name = chapter.name.trim().toLowerCase();
    if (names.has(name)) continue;
    names.add(name);
    added.push({ key: key++, name: chapter.name, done: false, plannedOn: chapter.plannedOn ?? "" });
  }
  return [...kept, ...added].slice(0, MAX_CHAPTERS);
}

/** The times a reminder can go: every half hour from noon to 9 PM, with the saved one in its place when it is between them. */
export function reminderTimes(saved: string): { value: string; label: string }[] {
  const halves = Array.from({ length: 19 }, (_, i) => `${String(12 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 === 0 ? "00" : "30"}`);
  return [...new Set([...halves, saved])].sort().map((value) => ({ value, label: clock12(value) }));
}
