import type { GridCell, TeacherChange } from "../types";
import { cellAt, teacherOf, weekDayIso, type GridModel } from "./timetable";

/** A saved lesson given to another teacher: what the school is asked about. */
export interface TeacherAsk {
  day: number;
  period: number;
  subjectId: string;
  teacherId: string;
  /** Who taught it as saved. */
  previousTeacherId: string;
  /** The subject's main teacher in this class; with none set, the one with the most periods of it. */
  mainTeacherId: string;
}

/** Who has the most periods of a subject in the saved week; with as many each, the one who comes first. */
function mostPeriods(saved: readonly GridCell[], subjectId: string): string | null {
  const counts = new Map<string, number>();
  for (const cell of [...saved].sort((a, b) => a.day - b.day || a.period - b.period)) {
    for (const lesson of cell.lessons) {
      if (lesson.subjectId === subjectId && lesson.teacherId) counts.set(lesson.teacherId, (counts.get(lesson.teacherId) ?? 0) + 1);
    }
  }
  return [...counts].reduce<[string, number] | null>((best, next) => (best && best[1] >= next[1] ? best : next), null)?.[0] ?? null;
}

/**
 * The subject's main teacher: the one chosen with "From now on" and not saved yet, else the class's list, else (as the server has it) the one
 * with the most periods of it.
 */
const mainOf = (model: GridModel, saved: readonly GridCell[], changes: readonly TeacherChange[], subjectId: string) => {
  const always = changes.filter((c) => c.subjectId === subjectId && c.scope === "always").at(-1)?.teacherId;
  return always ?? model.allotments.get(subjectId)?.teacherId ?? mostPeriods(saved, subjectId);
};

/** Who taught this lesson as it was saved, or null: no teacher, or the lesson was put in just now. */
export function savedTeacherOf(model: GridModel, saved: readonly GridCell[], day: number, period: number, subjectId: string): string | null {
  const lesson = cellAt(saved, day, period)?.lessons.find((l) => l.subjectId === subjectId);
  return lesson ? teacherOf(model, lesson) : null;
}

/**
 * Whether giving this lesson to `teacherId` needs the question "for how long?" (2026-12-10): a lesson that is saved with a teacher is given to
 * someone else. A lesson put in just now, "No teacher", the main teacher and the teacher it was saved with are simply done.
 */
export function teacherQuestion(
  model: GridModel,
  saved: readonly GridCell[],
  changes: readonly TeacherChange[],
  day: number,
  period: number,
  subjectId: string,
  teacherId: string | null
): TeacherAsk | null {
  const previousTeacherId = savedTeacherOf(model, saved, day, period, subjectId);
  const main = mainOf(model, saved, changes, subjectId);
  if (!teacherId || !previousTeacherId || teacherId === previousTeacherId || teacherId === main) return null;
  return { day, period, subjectId, teacherId, previousTeacherId, mainTeacherId: main ?? previousTeacherId };
}

/** "From now on": every period of the subject in the week goes to the new teacher. */
export const giveEveryPeriod = (cells: readonly GridCell[], subjectId: string, teacherId: string): GridCell[] =>
  cells.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.subjectId === subjectId ? { ...l, teacherId } : l)) }));

/** The answers that still say something about the week as it now is (a pick taken back later takes its answer with it). */
export const standingChanges = (changes: readonly TeacherChange[], cells: readonly GridCell[]): TeacherChange[] =>
  changes.filter((change) => cells.some((c) => c.lessons.some((l) => l.subjectId === change.subjectId && l.teacherId === change.teacherId)));

/** "14 Dec" of "2026-12-14". */
export const dayAndMonth = (date: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** The date "only that day" means: the day's date in the week on screen, or, when that is over, the next such weekday. */
export function oneDayDate(week: number, shownDate: string, day: number, today: string): string {
  const date = new Date(`${weekDayIso(week, shownDate, day)}T00:00:00Z`);
  const from = new Date(`${today}T00:00:00Z`);
  while (date < from) date.setUTCDate(date.getUTCDate() + 7);
  return date.toISOString().slice(0, 10);
}

/** The date and the next ones of the same weekday, a week apart (2026-12-26: the dates the How long question offers; four by default). */
export function nextDates(first: string, count = 4): string[] {
  const at = new Date(`${first}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(at.getTime() + i * 7 * 86_400_000).toISOString().slice(0, 10));
}
