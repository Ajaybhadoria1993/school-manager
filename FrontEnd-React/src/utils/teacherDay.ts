import type { DayDiaryItem, MyClass, MyClassAttendance, MyDayDuty, MyLesson, MyRow } from "../types";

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
