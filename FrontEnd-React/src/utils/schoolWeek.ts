import { clock12 } from "./clock";
import { ARRIVAL_LABEL, DEFAULT_SETUP, classesStart, clockToMinutes, generateDay, setupFromSlots, setupProblems, shiftBreaks, slotProblems, type DaySetup } from "./timings";
import type { Schedule, SchoolDayInput, Slot } from "../types";

/**
 * The school's week as a head thinks of it: one usual day (when school starts, how long a period is, how many, the lunch) and, for each
 * day of the week, whether it has school (that usual day) or is a holiday. Since 2026-12-24 (the owner) no day has a timing of its own: a short
 * Saturday is made by leaving its last periods empty in the timetable. It is read from the school's timings
 * for all classes and sent back as the rows of every day that has school (`PUT /timetable/school-day`), where the days that are the same
 * become one timing again. Timings made for some classes only are not part of it.
 */

export type DayMode = "usual" | "off";

export interface DayPlan {
  mode: DayMode;
}

export interface WeekPlan {
  usual: DaySetup;
  /** 1 = Monday ... 7 = Sunday. */
  days: Record<number, DayPlan>;
}

export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

const copy = (setup: DaySetup): DaySetup => ({ ...setup });
const sameRows = (a: readonly Slot[], b: readonly Slot[]) => a.length === b.length && a.every((s, i) => s.kind === b[i].kind && s.start === b[i].start && s.end === b[i].end);

const copyPlan = (plan: WeekPlan): WeekPlan => ({ usual: copy(plan.usual), days: Object.fromEntries(WEEK_DAYS.map((d) => [d, { mode: plan.days[d].mode }])) });

/**
 * The week from the school's timings: of the whole school (no `departmentId`), or of one department. The timing with the most days is
 * the usual day, and every day a timing covers has school (an older Saturday of its own reads as a usual day: saving makes it one); a day none covers (or a department's holiday, a timing with no rows) is a
 * holiday. A school with no timing yet starts at the usual numbers, Monday to Saturday; a department with no timing of its own starts
 * from the school's week (`schoolPlan`), so only what differs has to be changed. `handMade` names the timings whose rows were changed by
 * hand (saving here makes them again from their numbers).
 */
export function readWeek(schedules: readonly Schedule[], departmentId: string | null = null, schoolPlan?: WeekPlan): { plan: WeekPlan; isNew: boolean; handMade: string[] } {
  const mine = schedules.filter((s) => (departmentId ? s.departmentId === departmentId : s.scope === "all"));
  const working = mine.filter((s) => s.slots.some((slot) => slot.kind === "period"));
  if (working.length === 0) {
    if (departmentId && schoolPlan) return { plan: copyPlan(schoolPlan), isNew: true, handMade: [] };
    const usual = copy(DEFAULT_SETUP);
    const days: Record<number, DayPlan> = {};
    for (const d of WEEK_DAYS) days[d] = { mode: d === 7 ? "off" : "usual" };
    return { plan: { usual, days }, isNew: true, handMade: [] };
  }
  // The server lists the oldest first, so a tie keeps the oldest as the usual day.
  const main = working.reduce((best, s) => (s.days.length > best.days.length ? s : best), working[0]);
  const usual = setupFromSlots(main.slots);
  const days: Record<number, DayPlan> = {};
  for (const d of WEEK_DAYS) days[d] = { mode: working.some((s) => s.days.includes(d)) ? "usual" : "off" };
  const handMade = working.filter((s) => !sameRows(generateDay(setupFromSlots(s.slots)).slots, s.slots)).map((s) => s.name);
  return { plan: { usual, days }, isNew: false, handMade };
}

/** How many minutes later (negative: earlier) one start time is than another; null when either is not a whole time (a box half typed). */
export function shiftMinutes(from: string, to: string): number | null {
  const a = clockToMinutes(from);
  const b = clockToMinutes(to);
  return a === null || b === null ? null : b - a;
}

/**
 * The usual day was changed to `next` (2026-11-17, the winter shift). When the START moved, the lunch and the short break move with it, by the
 * same minutes: school starts an hour later, so does everything. A lunch that would leave the day stays as it is. `lastStart` is the last whole start the page saw: a box cleared and
 * typed again is measured from it. Anything else that changed (a period's length, how many periods) changes only that.
 */
export function moveStart(plan: WeekPlan, next: DaySetup, lastStart: string): WeekPlan {
  const was = clockToMinutes(plan.usual.start) !== null ? plan.usual.start : lastStart;
  const delta = next.start === plan.usual.start ? null : shiftMinutes(was, next.start);
  if (!delta) return { ...plan, usual: next };
  return { usual: shiftBreaks(next, delta), days: plan.days };
}

/** The days of the week that follow the school's usual day. */
export const usualDays = (plan: WeekPlan): number[] => WEEK_DAYS.filter((d) => plan.days[d]?.mode === "usual");

/** The numbers a day of the week follows, or null for a holiday. */
export function setupOf(plan: WeekPlan, day: number): DaySetup | null {
  const d = plan.days[day];
  return !d || d.mode === "off" ? null : plan.usual;
}

/** A class's or department's main timing: the one with the most days. */
export const mainTiming = <T extends { days: number[] }>(timings: readonly T[]): T => timings.reduce((best, t) => (t.days.length > best.days.length ? t : best), timings[0]);

/**
 * A class's or department's timings put on the school's times (the tick on School timings): every day of them (and of `also`) as the school has
 * that day, from its start, assembly, breaks and lunch, with as many periods as the timing covering the day has, but never more than the school
 * has (2026-12-25, owner: "jitne period uske, uske baad uski chutti"; more than the school's made Nursery run to 3:25 PM in a school ending at
 * 2:05 PM, and the school's own count took Pre-Primary's early leave away). A day the school is closed is left out: the classes then follow the school.
 */
export function followSchool(timings: readonly { days: number[]; slots: readonly Slot[] }[], plan: WeekPlan, also: readonly number[] = []): { day: number; slots: Slot[] }[] {
  const main = mainTiming(timings);
  const days = [...new Set([...timings.flatMap((t) => t.days), ...also])].sort((a, b) => a - b);
  return days.flatMap((day) => {
    const setup = setupOf(plan, day);
    if (!setup) return [];
    const own = (timings.find((t) => t.days.includes(day)) ?? main).slots.filter((s) => s.kind === "period").length;
    return [{ day, slots: generateDay({ ...setup, periods: Math.min(own, setup.periods) }).slots }];
  });
}

/**
 * What is sent: the rows of every day that has school, made from its numbers. For the whole school a holiday is left out; a department's
 * week names every day, a holiday with no rows (left out, the day would follow the school's timing).
 */
export function weekBody(plan: WeekPlan, departmentId: string | null = null): SchoolDayInput {
  const days = WEEK_DAYS.flatMap((day) => {
    const setup = setupOf(plan, day);
    if (setup) return [{ day, slots: generateDay(setup).slots }];
    return departmentId ? [{ day, slots: [] }] : [];
  });
  return departmentId ? { departmentId, days } : { days };
}

/**
 * A department's own day (2026-11-10, any department since 2026-11-13): the given rows, sent for the school's usual days only, so a day
 * the school keeps different (a short Saturday) and a holiday follow the school's timing for its classes too. A day not sent is not covered
 * by the department's timing (the server's rule).
 */
export function departmentRowsBody(school: WeekPlan, slots: Slot[], departmentId: string): SchoolDayInput {
  return { departmentId, days: usualDays(school).map((day) => ({ day, slots })) };
}

/** A department's own day made from the numbers of a day (see `departmentRowsBody`). */
export function departmentDayBody(school: WeekPlan, setup: DaySetup, departmentId: string): SchoolDayInput {
  return departmentRowsBody(school, generateDay(setup).slots, departmentId);
}

/** The rows of a department's usual day: the one of its own timings that covers most days. Empty when it has none (a holiday has no periods). */
export function departmentRows(schedules: readonly Schedule[], departmentId: string): Slot[] {
  const working = schedules.filter((s) => s.departmentId === departmentId && s.slots.some((slot) => slot.kind === "period"));
  if (working.length === 0) return [];
  return working.reduce((best, s) => (s.days.length > best.days.length ? s : best), working[0]).slots;
}

export interface WeekProblem {
  /** "usual" for the usual day, a day number for a day of its own, "week" for the week as a whole. */
  where: "usual" | "week" | number;
  message: string;
}

/**
 * The first thing wrong with a day's numbers: the lunch and the short break first, then what the rows made from them would be refused for.
 * A break that cuts a period short is not wrong (2026-12-19: fully custom timing); the boxes say it.
 */
export const dayProblem = (setup: DaySetup): string | undefined => setupProblems(setup)[0] ?? slotProblems(generateDay(setup).slots)[0]?.message;

/** What the server would refuse, said before anything is sent: no day with school, or a day whose numbers do not make a day. */
export function weekProblems(plan: WeekPlan): WeekProblem[] {
  const found: WeekProblem[] = [];
  const modes = WEEK_DAYS.map((d) => plan.days[d]?.mode ?? "off");
  if (modes.every((m) => m === "off")) return [{ where: "week", message: "Keep at least one day with school" }];
  const first = dayProblem(plan.usual);
  if (first) found.push({ where: "usual", message: first });
  return found;
}

/** A day's rows in a few words ("08:30 to 14:20 · 8 periods · lunch 10:30 to 11:00"); rows made by hand read as they are. */
export function rowsSummary(rows: readonly Slot[]): string {
  const periods = rows.filter((s) => s.kind === "period").length;
  if (periods === 0) return "No periods";
  const lunch = rows.find((s) => s.kind === "lunch");
  const rest = rows.find((s) => s.kind === "break" && s.label === "Short break");
  const firstPeriod = rows.find((s) => s.kind === "period");
  return [
    `${clock12(rows[0].start)} to ${clock12(rows[rows.length - 1].end)}`,
    rows[0].label === ARRIVAL_LABEL && firstPeriod ? `classes from ${clock12(firstPeriod.start)}` : null,
    `${periods} period${periods === 1 ? "" : "s"}`,
    lunch ? `lunch ${clock12(lunch.start)} to ${clock12(lunch.end)}` : "no lunch",
    rest ? `short break ${clock12(rest.start)} to ${clock12(rest.end)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "08:30 to 14:20 · 8 periods · lunch 10:30 to 11:00": a day in a few words. */
export function daySummary(setup: DaySetup): string {
  const { slots } = generateDay(setup);
  const periods = slots.filter((s) => s.kind === "period").length;
  const lunch = slots.find((s) => s.kind === "lunch");
  const rest = slots.find((s) => s.kind === "break" && s.label === "Short break" && s.start === setup.breakStart);
  if (slots.length === 0) return "No periods";
  return [
    `${clock12(slots[0].start)} to ${clock12(slots[slots.length - 1].end)}`,
    // School and classes start apart (2026-11-22): when the classes do.
    (setup.arrivalMinutes ?? 0) > 0 ? `classes from ${clock12(classesStart(setup)!)}` : null,
    `${periods} period${periods === 1 ? "" : "s"}`,
    lunch ? `lunch ${clock12(lunch.start)} to ${clock12(lunch.end)}` : "no lunch",
    rest ? `short break ${clock12(rest.start)} to ${clock12(rest.end)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
