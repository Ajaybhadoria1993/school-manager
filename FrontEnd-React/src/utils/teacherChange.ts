import type { GridCell, TeacherChange } from "../types";
import { cellAt, teacherOf, weekDayIso, weekNumberOf, type GridModel } from "./timetable";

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

/** The date `days` days after another. */
const daysAfter = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The Monday of a date's week. */
const mondayOf = (date: string) => daysAfter(date, 1 - (new Date(`${date}T00:00:00Z`).getUTCDay() || 7));

/**
 * The dates the How long question offers for a weekday (2027-01-01, the owner: "date sab dikhe, Week 1 se Week 4 tak"): every one from today to the
 * end of the month on screen, whichever week tab is open, and on until Week 1 to Week 4 are all there. Before, they were counted
 * from the week on screen: with Week 4 open, the dates of Weeks 1 to 3 were missing.
 */
export function periodDates(week: number, shownDate: string, day: number, today: string): string[] {
  const month = mondayOf(oneDayDate(week, shownDate, day, today)).slice(0, 7);
  const dates: string[] = [];
  const weeks = new Set<number>();
  let at = daysAfter(today, (day - (new Date(`${today}T00:00:00Z`).getUTCDay() || 7) + 7) % 7);
  while (weeks.size < 4 || mondayOf(at).slice(0, 7) <= month) {
    dates.push(at);
    weeks.add(weekNumberOf(mondayOf(at)));
    at = daysAfter(at, 7);
  }
  return dates;
}

/** Dates under the week each is in, in order: "Week 1" with its Monday and Tuesday. */
export function datesByWeek(dates: readonly string[]): { monday: string; week: number; dates: string[] }[] {
  const weeks = new Map<string, string[]>();
  for (const d of [...dates].sort()) weeks.set(mondayOf(d), [...(weeks.get(mondayOf(d)) ?? []), d]);
  return [...weeks].map(([monday, list]) => ({ monday, week: weekNumberOf(monday), dates: list }));
}
