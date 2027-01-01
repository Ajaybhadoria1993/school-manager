import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { indiaNow } from "../../../utils/clock";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import type { IDiaryEntry } from "../models/ClassWork";
import { CalendarService } from "./calendar.service";
import { changeableUntil } from "../../requests/constants";

/**
 * When a diary can be written and changed (the owner's rules, kept by the server so the website and the phone agree):
 * - 2026-12-29 ("har cheez 15 min tk hi rhe, fir admin s approve"; before, two changes a day): what is given (the class work with its chapter, the
 *   homework, each photo) is changed or taken off by who gave it for 15 minutes, then with a request the school admin accepted (docs/requests.md,
 *   `diary_entry` and `diary_photo`). Filling an empty half, or adding a photo, is giving, not changing;
 * - 2026-12-08, class work (CW): written any time ("CW to kabhi bhi, 2-3 din ka ek saath");
 * - 2026-12-08, homework (HW: its words and its photos): only while its day is open ("HW usi din, ya agar next day off ya koi function hai
 *   to agle din"). A day stays open until the next day of school begins: Saturday's homework can be written on Sunday morning, not on
 *   Monday. A day is no school for a class when it is a Sunday, a holiday of the calendar, or a special day of that class with no classes
 *   or a function (program). Closed, the homework is not written, changed or taken off (photos too, even with a request the admin accepted).
 */
/** No run of days off is longer than this (a long vacation); past it the day is closed. */
const LONGEST_BREAK = 62;

/** Two saves at the same moment: the second was made looking at what is no longer there. */
export const DIARY_SAVED_MEANWHILE = () => ApiError.conflict("This was saved from another place a moment ago. Open it again and check.", "DIARY_SAVED_MEANWHILE");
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

/** Whether the homework may still be written. `editsLeft` and `locked` are only for the phone app from before 2026-12-29, which reads them. */
export const homeworkState = (open: boolean) => ({ editsLeft: 0, locked: false, homeworkOpen: open });

type Halves = Pick<IDiaryEntry, "taught" | "homework" | "chapterId" | "taughtAt" | "taughtBy" | "homeworkAt" | "homeworkBy">;
export type DiaryHalf = "taught" | "homework";

/** Something is given in this half: words, or the chapter for the class work. */
export const halfGiven = (e: Halves | null | undefined, half: DiaryHalf): boolean => !!e && (half === "taught" ? e.taught !== "" || !!e.chapterId : e.homework !== "");
/** Until when `userId` may still change what is given in this half on their own, or null. */
export const halfUntil = (e: Halves, half: DiaryHalf, userId: string | undefined): Date | null =>
  halfGiven(e, half) ? changeableUntil(half === "taught" ? { createdAt: e.taughtAt, uploadedBy: e.taughtBy } : { createdAt: e.homeworkAt, uploadedBy: e.homeworkBy }, userId) : null;

/**
 * When this half was first given, and by whose login: its words (or chapter), or a photo that came before them; null while it is empty. An
 * entry from before 2026-12-29 did not keep these of each half: then it is the time the entry was first written, and no login.
 */
export function firstGiven(e: IDiaryEntry, half: DiaryHalf, files: { id: string; part: string; by?: string | null }[]): { at: Date; by: string | null } | null {
  const all = files.filter((f) => f.part === half).map((f) => ({ at: new Types.ObjectId(f.id).getTimestamp(), by: f.by ?? null }));
  if (halfGiven(e, half)) {
    const [at, by] = half === "taught" ? [e.taughtAt, e.taughtBy] : [e.homeworkAt, e.homeworkBy];
    all.push({ at: at ?? e.createdAt, by: by?.toString() ?? null });
  }
  return all.length === 0 ? null : all.reduce((first, g) => (g.at < first.at ? g : first));
}

/** The diary of a subject as the reads show it: the words, who wrote them, and when (first written, last changed), how many times, and what of it is open to the person looking. */
export function entryDto<F extends { id: string; part: string }>(e: IDiaryEntry, files: F[], viewerId?: string) {
  const half = (h: DiaryHalf) => {
    const until = halfUntil(e, h, viewerId);
    const at = firstGiven(e, h, files)?.at;
    return { given: halfGiven(e, h), ...(at ? { givenAt: at.toISOString() } : {}), ...(until ? { changeableUntil: until.toISOString() } : {}) };
  };
  return {
    id: e._id.toString(),
    changes: e.editCount ?? 0,
    halves: { taught: half("taught"), homework: half("homework") },
    taught: e.taught,
    homework: e.homework,
    chapterId: e.chapterId?.toString() ?? null,
    writtenBy: { name: e.writtenBy.name, role: e.writtenBy.role },
    writtenAt: e.createdAt.toISOString(),
    editedAt: e.updatedAt.toISOString(),
    files,
  };
}
