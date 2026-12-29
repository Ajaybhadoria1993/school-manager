import { Types } from "mongoose";
import { CalendarService } from "../../classroom/services/calendar.service";
import { NOT_INACTIVE } from "../../academics/models/status";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { DAYS } from "../../timetable/constants";
import { loadRules } from "../../timetable/services/schedule.service";
import { timingHistory, timingsOn } from "../../timetable/services/scheduleHistory";
import { resolveSchedule } from "../../timetable/services/scheduleRules";
import { SpecialDayService } from "../../timetable/services/specialDay.service";

/**
 * What each day is for the school (2026-11-06): does it run, from when to when, and is it a holiday. Teachers' attendance is worked out
 * from this: a day the school does not run, or a holiday, is not an absence; school ending is when a teacher who has not marked is absent.
 */
export interface SchoolDay {
  date: string;
  /** 1 = Monday ... 7 = Sunday. */
  weekday: number;
  /** The school runs this weekday (a timing of the school has it). With no timing set at all, every day but Sunday. */
  working: boolean;
  /** Minutes after midnight: the earliest start and the latest end of the timings that run this weekday; null when none is set. */
  start: number | null;
  end: number | null;
  /** The school's own holiday or a standard one it has not taken off. */
  holiday: string | null;
}

/**
 * The school's timings now, each class's or department's one only on the days an active class follows it (2026-12-29: the school ends with its last
 * class, and a timing nobody follows must not keep it open).
 */
async function timingsInUse(tenantId: string) {
  const [timings, classes] = await Promise.all([loadRules(tenantId), SchoolClass.find({ tenantId: new Types.ObjectId(tenantId), ...NOT_INACTIVE }).select("_id").lean()]);
  const followed = new Set(classes.flatMap((c) => DAYS.map((day) => `${resolveSchedule(timings, c._id.toString(), day)?.id}:${day}`)));
  return timings.map((t) => (t.scope === "only" ? { ...t, days: t.days.filter((day) => followed.has(`${t.id}:${day}`)) } : t));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-11-02" .. "2026-11-04" as every day between, both included. */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += DAY_MS) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/**
 * How many days of these days (both included, the days still to come too) the school runs (2026-12-18): a weekday a timing of the school
 * has, and not a holiday (a special day without classes counts as one). What the attendance pages and the dashboard call "working days".
 */
export async function workingDaysBetween(tenantId: string, from: string, to: string): Promise<number> {
  if (from > to) return 0;
  return workingCount(await schoolDays(tenantId, from, to));
}

/** How many of these days the school runs (a timing has the weekday, and it is not a holiday): a sheet that has read its days counts them without reading again. */
export const workingCount = (days: SchoolDay[]): number => days.filter((d) => d.working && !d.holiday).length;

export async function schoolDays(tenantId: string, from: string, to: string): Promise<SchoolDay[]> {
  const days = eachDay(from, to);
  if (days.length === 0) return [];
  const school = new Types.ObjectId(tenantId);
  const [current, history, holidays, specials] = await Promise.all([
    timingsInUse(tenantId),
    timingHistory(tenantId, from),
    CalendarService.holidaysBetween(school, from, to),
    SpecialDayService.between(school, from, to),
  ]);
  return days.map((date) => {
    const weekday = weekdayOf(date);
    // A special day of the whole school (2026-11-22) is read with its own hours; one without classes and without a program is like a holiday. With a
    // program (2026-12-04) the school is open for it: the day runs from the first of the classes and the program to the last. One for some classes
    // leaves the school's day as it is.
    const special = specials.find((s) => s.date <= date && s.endDate >= date && s.classIds.length === 0);
    if (special && !holidays.some((h) => h.startDate <= date && h.endDate >= date)) {
      const rows = [...special.slots, ...(special.activity ? [special.activity] : [])];
      return rows.length === 0
        ? { date, weekday, working: false, start: null, end: null, holiday: special.title }
        : { date, weekday, working: true, start: Math.min(...rows.map((x) => x.start)), end: Math.max(...rows.map((x) => x.end)), holiday: null };
    }
    // A day is read with the timing that was in force on it (a Saturday taken off later is still a school day, and an absence, before the change).
    const schedules = timingsOn(date, history, current);
    const running = schedules.filter((s) => s.days.includes(weekday) && s.slots.length > 0);
    const holiday = holidays.find((h) => h.startDate <= date && h.endDate >= date);
    return {
      date,
      weekday,
      working: schedules.length === 0 ? weekday !== 7 : running.length > 0,
      start: running.length > 0 ? Math.min(...running.map((s) => Math.min(...s.slots.map((x) => x.start)))) : null,
      end: running.length > 0 ? Math.max(...running.map((s) => Math.max(...s.slots.map((x) => x.end)))) : null,
      holiday: holiday?.title ?? null,
    };
  });
}
