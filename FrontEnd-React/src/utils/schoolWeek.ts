import { clock12 } from "./clock";
import { ARRIVAL_LABEL, DEFAULT_SETUP, classesStart, clockToMinutes, generateDay, setupFromSlots, setupProblems, shiftBreaks, shiftSetup, slotProblems, type DaySetup } from "./timings";
import type { Schedule, SchoolDayInput, Slot } from "../types";

/**
 * The school's week as a head thinks of it: one usual day (when school starts, how long a period is, how many, the lunch) and, for each
 * day of the week, whether it is that usual day, a day of its own (a short Saturday) or a holiday. It is read from the school's timings
 * for all classes and sent back as the rows of every day that has school (`PUT /timetable/school-day`), where the days that are the same
 * become one timing again. Timings made for some classes only are not part of it.
 */

export type DayMode = "usual" | "own" | "off";

export interface DayPlan {
  mode: DayMode;
  /** The day's own numbers, used when `mode` is "own" (a day that becomes "own" starts from a copy of the usual day). */
  setup: DaySetup;
}

export interface WeekPlan {
  usual: DaySetup;
  /** 1 = Monday ... 7 = Sunday. */
  days: Record<number, DayPlan>;
}

export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

const copy = (setup: DaySetup): DaySetup => ({ ...setup });
const sameRows = (a: readonly Slot[], b: readonly Slot[]) => a.length === b.length && a.every((s, i) => s.kind === b[i].kind && s.start === b[i].start && s.end === b[i].end);

const copyPlan = (plan: WeekPlan): WeekPlan => ({ usual: copy(plan.usual), days: Object.fromEntries(WEEK_DAYS.map((d) => [d, { mode: plan.days[d].mode, setup: copy(plan.days[d].setup) }])) });

/**
 * The week from the school's timings: of the whole school (no `departmentId`), or of one department. The timing with the most days is
 * the usual day; a day another one covers is a day of its own; a day none covers (or a department's holiday, a timing with no rows) is a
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
    for (const d of WEEK_DAYS) days[d] = { mode: d === 7 ? "off" : "usual", setup: copy(usual) };
    return { plan: { usual, days }, isNew: true, handMade: [] };
  }
  // The server lists the oldest first, so a tie keeps the oldest as the usual day.
  const main = working.reduce((best, s) => (s.days.length > best.days.length ? s : best), working[0]);
  const usual = setupFromSlots(main.slots);
  const days: Record<number, DayPlan> = {};
  for (const d of WEEK_DAYS) {
    const timing = working.find((s) => s.days.includes(d));
    if (!timing) days[d] = { mode: "off", setup: copy(usual) };
    else if (timing === main) days[d] = { mode: "usual", setup: copy(usual) };
    else days[d] = { mode: "own", setup: setupFromSlots(timing.slots) };
  }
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
 * The usual day was changed to `next` (2026-11-17, the winter shift). When the START moved, the lunch and the short break move with it, and
 * so does every day of the week that has hours of its own (a short Saturday), by the same minutes: school starts an hour later, so does
 * everything. A lunch or a day that would leave the day stays as it is. `lastStart` is the last whole start the page saw: a box cleared and
 * typed again is measured from it. Anything else that changed (a period's length, how many periods) changes only that.
 */
export function moveStart(plan: WeekPlan, next: DaySetup, lastStart: string): WeekPlan {
  const was = clockToMinutes(plan.usual.start) !== null ? plan.usual.start : lastStart;
  const delta = next.start === plan.usual.start ? null : shiftMinutes(was, next.start);
  if (!delta) return { ...plan, usual: next };
  const days = Object.fromEntries(WEEK_DAYS.map((d) => [d, plan.days[d].mode === "own" ? { mode: "own" as const, setup: shiftSetup(plan.days[d].setup, delta) ?? plan.days[d].setup } : plan.days[d]]));
  return { usual: shiftBreaks(next, delta), days };
}

/** The days of the week that follow the school's usual day. */
export const usualDays = (plan: WeekPlan): number[] => WEEK_DAYS.filter((d) => plan.days[d]?.mode === "usual");

/** The numbers a day of the week follows, or null for a holiday. */
export function setupOf(plan: WeekPlan, day: number): DaySetup | null {
  const d = plan.days[day];
  if (!d || d.mode === "off") return null;
  return d.mode === "usual" ? plan.usual : d.setup;
}

/** A class's or department's main timing: the one with the most days. */
export const mainTiming = <T extends { days: number[] }>(timings: readonly T[]): T => timings.reduce((best, t) => (t.days.length > best.days.length ? t : best), timings[0]);

/**
 * A class's or department's timings put on the school's times (2026-12-19, the tick on School timings): every day of them (and of `also`) as the
 * school has that day, from its start, assembly, breaks and lunch too, up to as many periods as the timing covering the day has. On the school's
 * usual day that many even when the school has fewer (at the school's usual length); on a day the school keeps different, no more than the school
 * has. A day the school is closed is left out: the classes then follow the school.
 */
export function followSchool(timings: readonly { days: number[]; slots: readonly Slot[] }[], plan: WeekPlan, also: readonly number[] = []): { day: number; slots: Slot[] }[] {
  const main = mainTiming(timings);
  const days = [...new Set([...timings.flatMap((t) => t.days), ...also])].sort((a, b) => a - b);
  return days.flatMap((day) => {
    const setup = setupOf(plan, day);
    if (!setup) return [];
    const own = (timings.find((t) => t.days.includes(day)) ?? main).slots.filter((s) => s.kind === "period").length;
    return [{ day, slots: generateDay({ ...setup, periods: plan.days[day].mode === "usual" ? own : Math.min(own, setup.periods) }).slots }];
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
  if (modes.includes("usual")) {
    const first = dayProblem(plan.usual);
    if (first) found.push({ where: "usual", message: first });
  }
  for (const d of WEEK_DAYS) {
    if (plan.days[d]?.mode !== "own") continue;
    const first = dayProblem(plan.days[d].setup);
    if (first) found.push({ where: d, message: first });
  }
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
