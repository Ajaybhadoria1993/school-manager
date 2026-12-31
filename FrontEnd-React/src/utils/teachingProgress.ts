import { MAX_CHAPTERS } from "../constants/classwork";
import type { ChapterDraft, ChapterSource, DayDiaryItem, DiaryPart } from "../types";
import { clock12 } from "./exams";

/** The query of a class chosen in the filter, written "classId:sectionId" ("classId:none" for a class without sections). */
export const classKey = (c: { classId: string; sectionId: string | null }) => `${c.classId}:${c.sectionId ?? "none"}`;
/** The key of one subject of one class (a row of a day's class work). */
export const subjectKey = (c: { classId: string; sectionId: string | null; subjectId: string }) => `${classKey(c)}:${c.subjectId}`;
/** The key of a row of the school's report: a subject two teachers take that day has a row under each of them. */
export const reportKey = (i: Pick<DayDiaryItem, "classId" | "sectionId" | "subjectId" | "teacherId">) => `${i.teacherId ?? "none"}:${subjectKey(i)}`;

/** How the class work or the homework of a subject stands on a day. `none`: nothing was expected of it that day. */
export type HalfState = "given" | "missing" | "notyet" | "away" | "none";

/** Given: words, a photo, or (class work) the chapter taught. Nothing given is only "missing" once the subject's periods are over and its teacher was here. */
export function halfState(item: Pick<DayDiaryItem, "entry" | "teacherAway" | "over" | "due">, part: DiaryPart): HalfState {
  const { entry } = item;
  if (entry && (entry[part].trim() || entry.files?.some((f) => f.part === part) || (part === "taught" && entry.chapterId))) return "given";
  if (item.teacherAway) return "away";
  if (!item.due) return "none";
  return item.over ? "missing" : "notyet";
}

/** Who gave the class work or the homework, when it was the other teacher of the subject; null when it was the row's own, or nothing is given. */
export const writerOf = (item: DayDiaryItem, part: DiaryPart): string | null => (halfState(item, part) === "given" ? (item.entry?.halves?.[part]?.by ?? null) : null);

/**
 * What a teacher can still be reminded of on a day, a line per class ("Class 1: English, Mathematics (homework)"): the halves shown as "Not
 * given", without the homework of a day that is closed for it. The server asks for the same (reminders.service.ts `remindNow`).
 */
export function owedLines(items: DayDiaryItem[]): string[] {
  const classes = new Map<string, string[]>();
  for (const item of items) {
    const classWork = halfState(item, "taught") === "missing";
    const homework = halfState(item, "homework") === "missing" && item.homeworkOpen !== false;
    if (!classWork && !homework) continue;
    const subject = classWork && homework ? item.subjectName : `${item.subjectName} (${classWork ? "class work" : "homework"})`;
    classes.set(item.classLabel, [...(classes.get(item.classLabel) ?? []), subject]);
  }
  return [...classes].map(([label, subjects]) => `${label}: ${subjects.join(", ")}`);
}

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
