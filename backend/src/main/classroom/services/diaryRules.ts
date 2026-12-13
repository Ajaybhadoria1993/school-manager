import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import type { IDiaryEntry } from "../models/ClassWork";
import { CalendarService } from "./calendar.service";

/**
 * When a diary can be written and changed (the owner's rules, kept by the server so the website and the phone agree):
 * - 2026-12-06: written, then changed up to `EDITS_TODAY` times while its day is open;
 * - 2026-12-08, class work (CW): written any time ("CW to kabhi bhi, 2-3 din ka ek saath"), with the same changes;
 * - 2026-12-08, homework (HW: its words and its photos): only while its day is open ("HW usi din, ya agar next day off ya koi function hai
 *   to agle din"). A day stays open until the next day of school begins: Saturday's homework can be written on Sunday morning, not on
 *   Monday. A day is no school for a class when it is a Sunday, a holiday of the calendar, or a special day of that class with no classes
 *   or a function (program). Closed, the homework is not written, changed or taken off (photos too, even with a request the admin accepted).
 */
export const EDITS_TODAY = 2;

/** No run of days off is longer than this (a long vacation); past it the day is closed. */
const LONGEST_BREAK = 62;

export const DIARY_LOCKED = () => ApiError.conflict("This class work and homework was saved before and cannot be changed any more.", "DIARY_LOCKED");
export const HOMEWORK_CLOSED = () =>
  ApiError.conflict("The day is over: homework is given on the day, or before the next school day. Class work can still be written.", "HOMEWORK_CLOSED");

const SUNDAY = 0;
const nextDay = (day: string) => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** The days after `date`, up to and including `today`. */
export function daysAfter(date: string, today: string): string[] {
  const days: string[] = [];
  for (let d = nextDay(date); d <= today && days.length <= LONGEST_BREAK; d = nextDay(d)) days.push(d);
  return days;
}

/** "Today" for the diary: the Indian day of the school's clock (a test can set it). */
export const diaryToday = () => indiaNow().date;

/**
 * Whether the diary of `date` is still open, class by class: it is today, or every day since then has been no school for that class.
 * One read of the holidays and special days for all the classes of a page.
 */
export async function diaryOpenOn(tenantId: string, date: string, today = diaryToday()): Promise<(classId: string) => boolean> {
  if (date === today) return () => true;
  if (date > today) return () => false;
  const days = daysAfter(date, today);
  if (days.length > LONGEST_BREAK) return () => false;
  const weekdays = days.filter((d) => new Date(`${d}T00:00:00.000Z`).getUTCDay() !== SUNDAY);
  if (weekdays.length === 0) return () => true;
  const [holidays, specials] = await Promise.all([
    CalendarService.holidaysBetween(tenantId, weekdays[0], weekdays[weekdays.length - 1]),
    SpecialDayService.between(tenantId, weekdays[0], weekdays[weekdays.length - 1]),
  ]);
  const schoolDays = weekdays.filter((d) => !holidays.some((h) => h.startDate <= d && h.endDate >= d));
  if (schoolDays.length === 0) return () => true;
  const noClasses = specials.filter((s) => s.slots.length === 0 || !!s.activity);
  return (classId) =>
    schoolDays.every((d) =>
      noClasses.some((s) => s.date <= d && s.endDate >= d && (s.classIds.length === 0 || s.classIds.some((c) => c.toString() === classId)))
    );
}

/**
 * How many more saves may change the day's entry: `editsLeft`, whether it is `locked` (written, and no change left), and whether its
 * homework may still be written (`homeworkOpen`). Without an entry yet it is what is left after the first save, which is free.
 */
export function editsOf(open: boolean, entry: Pick<IDiaryEntry, "editCount"> | null | undefined) {
  const editsLeft = Math.max(0, EDITS_TODAY - (entry?.editCount ?? 0));
  return { editsLeft, locked: !!entry && editsLeft === 0, homeworkOpen: open };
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
