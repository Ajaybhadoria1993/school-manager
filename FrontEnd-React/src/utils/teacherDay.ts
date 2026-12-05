import type { DayDiaryItem, MyClass, MyClassAttendance, MyDayDuty, MyLesson, MyRow } from "../types";
import { clockToMinutes } from "./timings";

/** The rules of a teacher's home: one day of their periods, their classes and their class work. */

export const unitKeyOf = (c: { classId: string; sectionId: string | null }) => `${c.classId}:${c.sectionId ?? ""}`;

/**
 * Whether the day's attendance of this class is theirs to see: a class they hold a post in, or (today only) one whose attendance they were
 * given; never where the school took it from their post.
 */
export const seesAttendanceOf = (c: MyClass, isToday: boolean) => (c.isClassTeacher || !!c.isHelper || (isToday && !!c.coversToday)) && c.attendance !== "none";

/** The lessons that are held: a class writing an exam that day has none (2026-12-03). */
export const held = (lessons: readonly MyLesson[]) => lessons.filter((l) => !l.exam);

/** The exam duty that falls in this time, if any (times are "HH:MM"). */
export const dutyIn = (row: { start: string; end: string }, duties: readonly MyDayDuty[] = []) => duties.find((d) => d.startTime < row.end && d.endTime > row.start);

/** How many periods of the day have a class and how many are free (breaks are neither; a period spent on exam duty is not free). */
export function periodCount(rows: readonly MyRow[], duties: readonly MyDayDuty[] = []) {
  const periods = rows.filter((r) => r.kind === "period");
  const busy = periods.filter((r) => held(r.lessons).length > 0).length;
  const free = periods.filter((r) => held(r.lessons).length === 0 && !dutyIn(r, duties)).length;
  return { busy, free };
}

/** The diary line of a lesson: the same class (or section) and subject. */
export const diaryOf = (items: readonly DayDiaryItem[], lesson: MyLesson) =>
  items.find((i) => i.classId === lesson.classId && (i.sectionId ?? null) === (lesson.sectionId ?? null) && i.subjectName === lesson.subjectName);

/** The day's class work: how many of the subjects expected that day are written. */
export function written(items: readonly DayDiaryItem[]) {
  const due = items.filter((i) => i.due);
  return { done: due.filter((i) => i.entry).length, due: due.length };
}

/** What stands in place of the numbers of a class's day, or null when the day has them. */
export function noNumbers(day: MyClassAttendance): string | null {
  if (day.holiday) return `Holiday: ${day.holiday.title}`;
  if (day.closed) return "School is closed";
  return day.saved ? null : "Not taken";
}

/** A period they hold: it has a class of theirs that is neither writing an exam nor taken by someone else. */
export const holds = (row: MyRow) => row.kind === "period" && row.lessons.some((l) => !l.exam && !l.takenBy);

/**
 * Where the day stands at this minute of it: the row going on (a period or a break), their next period and how far off it is, and whether
 * the periods they hold are all behind them.
 */
export function dayNow(rows: readonly MyRow[], minutes: number) {
  const at = (clock: string) => clockToMinutes(clock) ?? 0;
  const now = rows.find((r) => at(r.start) <= minutes && minutes < at(r.end)) ?? null;
  const next = rows.find((r) => holds(r) && at(r.start) > minutes) ?? null;
  const mine = rows.filter(holds);
  return { now, next, inMinutes: next ? at(next.start) - minutes : null, over: mine.length > 0 && mine.every((r) => at(r.end) <= minutes) };
}

/** "in 27 min", "in 2 h 27 min". */
export function inWords(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `in ${[h > 0 ? `${h} h` : "", m > 0 || h === 0 ? `${m} min` : ""].filter(Boolean).join(" ")}`;
}
