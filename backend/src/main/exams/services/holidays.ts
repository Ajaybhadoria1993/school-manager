import { Types } from "mongoose";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { CalendarService } from "../../classroom/services/calendar.service";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { loadRules } from "../../timetable/services/schedule.service";
import { resolveSchedule } from "../../timetable/services/scheduleRules";
import { SpecialDayService, specialFor } from "../../timetable/services/specialDay.service";
import { shortDay } from "./text";

export const DAY_PASSED = "That day has passed: choose today or a later day";

/** Test suites write exams on fixed days that are behind today; only under NODE_ENV=test can the rule be off (vitest.config.mts). */
const pastAllowed = () => process.env.NODE_ENV === "test" && process.env.PAST_EXAM_DAYS === "allow";

/**
 * No exam and no class test is put on a day that has passed (2026-12-13, the owner). Asked only about a day being set or moved: what already
 * stands on an old day can still be renamed, marked and changed otherwise.
 */
export const dayPassed = (day: string): boolean => !pastAllowed() && day < todayInIndia();

/** Why there is no school on a day. */
export interface DayOff {
  kind: "sunday" | "holiday" | "no_classes" | "weekly_off";
  /** For a badge and a list: "Gandhi Jayanti", "Annual Function", "Weekly off", "Sunday". */
  name: string;
  /** "13 Dec is a Sunday", "19 Dec is a weekly off": the start of a refusal. */
  message: string;
}

const WEEK = [1, 2, 3, 4, 5, 6, 7];
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/**
 * Is there school on a day of these days (2026-12-13, the owner: exams, papers and class tests keep one rule): not on a Sunday, a holiday
 * (the school's own or a standard one it has not taken off), a special day without classes, or a weekly off of the school's timings. Asked
 * for one class, or for the whole school (no class). A school day answers null.
 *
 * The weekly off is each class's own: a class has school on the weekdays a timing it follows runs (`resolveSchedule`). A class no timing
 * covers, and the whole school, have school on the weekdays any timing runs; with no timing set at all, every day but Sunday. A special
 * day with classes opens a weekly off.
 */
export async function daysOffBetween(tenantId: string, from: string, to: string): Promise<(day: string, classId?: string) => DayOff | null> {
  const [holidays, specials, rules] = await Promise.all([CalendarService.holidaysBetween(tenantId, from, to), SpecialDayService.between(tenantId, from, to), loadRules(tenantId)]);
  const schoolWeek = new Set(rules.filter((r) => r.slots.some((s) => s.kind === "period")).flatMap((r) => r.days));
  const weeks = new Map<string, Set<number>>();
  const weekOf = (classId?: string) => {
    if (!classId) return schoolWeek;
    let week = weeks.get(classId);
    if (!week) {
      const own = WEEK.filter((d) => resolveSchedule(rules, classId, d));
      week = own.length > 0 ? new Set(own) : schoolWeek;
      weeks.set(classId, week);
    }
    return week;
  };
  return (day, classId) => {
    const is = (kind: DayOff["kind"], name: string, words: string): DayOff => ({ kind, name, message: `${shortDay(day)} ${words}` });
    if (weekdayOf(day) === 7) return is("sunday", "Sunday", "is a Sunday");
    const holiday = holidays.find((h) => h.startDate <= day && h.endDate >= day);
    if (holiday) return is("holiday", holiday.title, `is a holiday (${holiday.title})`);
    const here = specials.filter((s) => s.date <= day && s.endDate >= day && (s.classIds.length === 0 || (!!classId && s.classIds.some((c) => c.toString() === classId))));
    // The one the class follows (its own over the whole school's, 2026-12-25) says whether it has classes.
    const followed = specialFor(here, classId);
    const closed = followed && followed.slots.length === 0 ? followed : undefined;
    if (closed) return is("no_classes", closed.title, `has no classes (${closed.title})`);
    const week = weekOf(classId);
    if (here.length === 0 && week.size > 0 && !week.has(weekdayOf(day))) return is("weekly_off", "Weekly off", "is a weekly off");
    return null;
  };
}

/**
 * Every day without school from today to the end of the running year, with its reason: what the calendar of a form does not offer
 * (2026-12-13: the Sunday and the holiday are not picked and then refused). For one class, or for the whole school.
 */
export async function daysOffAhead(tenantId: string, classId?: string): Promise<{ date: string; reason: string; message: string }[]> {
  const yearId = await AcademicYearService.activeYearId(tenantId);
  const year = yearId ? await AcademicYear.findOne({ _id: yearId, tenantId: new Types.ObjectId(tenantId) }).select("endDate").lean() : null;
  if (!year) return [];
  const last = year.endDate.toISOString().slice(0, 10);
  const off = await daysOffBetween(tenantId, todayInIndia(), last);
  const items: { date: string; reason: string; message: string }[] = [];
  for (let t = Date.parse(`${todayInIndia()}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const why = off(date, classId);
    if (why) items.push({ date, reason: why.name, message: why.message });
  }
  return items;
}

/**
 * For each of these (a paper, a test) why its day is no longer a school day for one of its classes, by name; null while it is one. A day
 * declared off after it was set (a sudden holiday) does not undo it, so the pages show it and the school moves it.
 */
export async function dayOffNames(tenantId: string, items: { date: string; classIds: string[] }[]): Promise<(string | null)[]> {
  if (items.length === 0) return [];
  const days = items.map((i) => i.date).sort();
  const off = await daysOffBetween(tenantId, days[0], days[days.length - 1]);
  return items.map((i) => i.classIds.map((c) => off(i.date, c)?.name).find(Boolean) ?? null);
}
