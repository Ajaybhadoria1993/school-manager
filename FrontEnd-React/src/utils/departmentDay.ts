import { clock12 } from "./clock";
import { MAX_BREAK_MINUTES, MAX_LUNCH_MINUTES, MAX_PERIODS, MIN_PERIOD_MINUTES } from "../constants/timetable";
import type { Schedule, Slot } from "../types";
import { daySummaryOf } from "./classWeek";
import { dayProblem, departmentRows, readWeek, rowsSummary } from "./schoolWeek";
import { isPrePrimaryName } from "./timetable";
import { ARRIVAL_LABEL, SHORT_BREAK_LABEL, clockToMinutes, formatMinutes, generateDay, minutesToClock, slotProblems, wholeRow, type BreakClash, type DaySetup, shiftClock } from "./timings";

/**
 * A department's own day on the School timings page. Most departments set it like the school's: when school starts, how long a period is,
 * how many, the lunch (`periods`). **Pre-Primary** is set as **hours** (2026-11-13, user: one teacher teaches one thing a day, so periods do
 * not matter): from when to when, and a lunch if there is one. The periods are made from the school's own length of a period, the last one
 * cut to end where the day ends, so the timetable still has its rows (a whole day can go to one subject there).
 */

export interface Hours {
  start: string;
  end: string;
  /** The lunch, from when to when; null for a day without one. */
  lunchStart: string | null;
  lunchEnd: string | null;
  /** How long a period of this department is (2026-11-22, its own when it is given one); the school's when missing. */
  periodMinutes?: number;
  /** Time to come in after school starts, before the first period (2026-11-22: school time and class time apart, an "Arrival" row); none when missing. */
  arrivalMinutes?: number;
  /** An assembly before the first period (2026-12-29, owner: as in a class's timing); none when missing. */
  assemblyMinutes?: number;
  /** Periods with a time of their own (2026-12-19), by period number; the rest are of the usual length. */
  periodLengths?: Record<number, number>;
}

/** The length of a period of a day set by hours: its own, else the school's. */
const lengthOf = (hours: Hours, schoolPeriod: number) => hours.periodMinutes ?? schoolPeriod;

const lengthOfRow = (s: Slot) => s.fullMinutes ?? (clockToMinutes(s.end) ?? 0) - (clockToMinutes(s.start) ?? 0);

/** The length most periods of some rows have (the usual one), or null when there is no period. */
function usualLength(rows: readonly Slot[]): number | null {
  const counts = new Map<number, number>();
  for (const s of rows) if (s.kind === "period") counts.set(lengthOfRow(s), (counts.get(lengthOfRow(s)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}

export type DeptSetup = { kind: "periods"; setup: DaySetup } | { kind: "hours"; hours: Hours };

/** Only Pre-Primary, however it is written, is set as hours. */
export const isHoursDepartment = (name: string): boolean => isPrePrimaryName(name);

/**
 * The hours of a day's rows: when the first starts and the last ends, the lunch, how long most of its periods are, and what comes before the first
 * period: the time to come in and the assembly.
 */
export function hoursFromRows(rows: readonly Slot[]): Hours {
  const lunch = rows.find((s) => s.kind === "lunch");
  const length = usualLength(rows);
  const start = rows[0]?.start ?? "";
  // Before the lunch, when a lunch comes first of all (2026-12-29: its minutes read as time to come in moved the periods on the next save).
  // A few minutes left before that lunch (the page's own short break) are not time to come in either.
  const lead = rows.slice(0, Math.max(0, rows.findIndex((s) => s.kind !== "break")));
  const minutesOf = (arrival: boolean) => lead.reduce((sum, s) => (s.label === SHORT_BREAK_LABEL || (s.label === ARRIVAL_LABEL) !== arrival ? sum : sum + lengthOfRow(s)), 0);
  const coming = minutesOf(true);
  const assembly = minutesOf(false);
  // The last period is as long as is left before school ends, so it is a time of its own only when the end alone would not make it: much longer
  // than the usual one (a shorter one, or one a few minutes longer, comes out of the end of school as it is).
  const periods = rows.filter((s) => s.kind === "period");
  const own = periods.flatMap((p, i) => {
    const minutes = lengthOfRow(p);
    const last = i === periods.length - 1;
    return length && minutes !== length && (!last || minutes >= length + MIN_PERIOD_MINUTES) ? [[i + 1, minutes] as const] : [];
  });
  return {
    start,
    end: rows[rows.length - 1]?.end ?? "",
    lunchStart: lunch?.start ?? null,
    lunchEnd: lunch?.end ?? null,
    ...(coming > 0 ? { arrivalMinutes: coming } : {}),
    ...(assembly > 0 ? { assemblyMinutes: assembly } : {}),
    ...(length ? { periodMinutes: length } : {}),
    ...(own.length > 0 ? { periodLengths: Object.fromEntries(own) } : {}),
  };
}

/**
 * The rows of a day that runs from `hours.start` to `hours.end`: periods of `periodMinutes` one after another, the lunch at its own time,
 * the last period cut to end where the day ends (a bit left that is too short for a period goes to the last one, so the day still ends
 * when it was said to). Null when the hours make no day: a time is missing, the end is not after the start, or there is no room for a period.
 */
export function hoursRows(hours: Hours, periodMinutes: number): Slot[] | null {
  const from = clockToMinutes(hours.start);
  const to = clockToMinutes(hours.end);
  if (from === null || to === null || to <= from) return null;
  const { slots } = generateDay({
    start: hours.start,
    periodMinutes: lengthOf(hours, periodMinutes),
    periodLengths: hours.periodLengths,
    periods: MAX_PERIODS,
    assemblyMinutes: hours.assemblyMinutes ?? 0,
    arrivalMinutes: hours.arrivalMinutes,
    lunchStart: hours.lunchStart,
    lunchEnd: hours.lunchEnd,
    breakStart: null,
    breakEnd: null,
  });
  const rows: Slot[] = [];
  for (const slot of slots) {
    const opens = clockToMinutes(slot.start) ?? 0;
    const closes = clockToMinutes(slot.end) ?? 0;
    if (opens >= to) break;
    if (closes <= to) {
      rows.push(slot);
      continue;
    }
    // This row runs past the end of the day: a period is cut to end with it (when that is still a period), a break is dropped.
    const last = rows[rows.length - 1];
    if (slot.kind === "period" && to - opens >= MIN_PERIOD_MINUTES) rows.push({ ...slot, end: hours.end });
    else if (slot.kind === "period" && last?.kind === "period") rows[rows.length - 1] = { ...last, end: hours.end };
    break;
  }
  // A day does not end with a break.
  while (rows.length > 0 && rows[rows.length - 1].kind !== "period") rows.pop();
  // The last period is as long as it is (a lunch it was cut by may have been dropped with the end of the day).
  if (rows.length === 0) return null;
  rows[rows.length - 1] = wholeRow(rows[rows.length - 1]);
  return rows;
}

/**
 * One period of a day of hours given a time of its own (the usual length takes its own away). The periods after it keep their lengths, so a
 * lunch after it and the end of school move by the same minutes.
 */
export function withHoursPeriodLength(hours: Hours, schoolPeriod: number, period: number, minutes: number): Hours {
  const slot = hoursRows(hours, schoolPeriod)?.filter((s) => s.kind === "period")[period - 1];
  if (!slot) return hours;
  const to = clockToMinutes(slot.end) ?? 0;
  const delta = minutes - (to - (clockToMinutes(slot.start) ?? 0));
  const end = shiftClock(hours.end, delta);
  if (end === null) return hours;
  const next: Hours = { ...hours, end };
  if (hours.lunchStart !== null && hours.lunchEnd !== null && (clockToMinutes(hours.lunchStart) ?? 0) >= to) {
    next.lunchStart = shiftClock(hours.lunchStart, delta) ?? hours.lunchStart;
    next.lunchEnd = shiftClock(hours.lunchEnd, delta) ?? hours.lunchEnd;
  }
  const lengths = { ...hours.periodLengths };
  if (minutes === lengthOf(hours, schoolPeriod)) delete lengths[period];
  else lengths[period] = minutes;
  next.periodLengths = lengths;
  if (Object.keys(lengths).length === 0) delete next.periodLengths;
  return next;
}

/** What is wrong with the hours themselves (a time missing, the end before the start, a lunch outside them), before the periods are looked at. */
function hoursBasics(hours: Hours): string | undefined {
  const from = clockToMinutes(hours.start);
  const to = clockToMinutes(hours.end);
  if (from === null || to === null) return "Enter when the department starts and ends";
  if (to <= from) return "The department must end after it starts";
  // The first period starts after the department does (the time to come in between) and before it ends.
  const arrival = hours.arrivalMinutes ?? 0;
  if (arrival < 0) return `Classes can start at ${clock12(hours.start)} at the earliest, when the department starts`;
  const first = from + arrival + (hours.assemblyMinutes ?? 0);
  if (first >= to) return "Classes must end after they start";
  if (arrival > MAX_BREAK_MINUTES) return `Classes start at ${clock12(minutesToClock(from + arrival))}, ${formatMinutes(arrival)} after the department starts at ${clock12(hours.start)}. Keep them within ${formatMinutes(MAX_BREAK_MINUTES)}`;
  if (hours.lunchStart !== null || hours.lunchEnd !== null) {
    const lunchFrom = hours.lunchStart ? clockToMinutes(hours.lunchStart) : null;
    const lunchTo = hours.lunchEnd ? clockToMinutes(hours.lunchEnd) : null;
    if (lunchFrom === null || lunchTo === null) return "Enter the lunch times";
    if (lunchTo <= lunchFrom) return "The lunch must end after it starts";
    if (lunchTo - lunchFrom > MAX_LUNCH_MINUTES) return `The lunch lasts up to ${MAX_LUNCH_MINUTES} minutes`;
    if (lunchFrom < from || lunchTo > to) return "The lunch must be inside the class hours";
    if (lunchFrom < first) return "The lunch must start after classes start";
  }
  return undefined;
}

/** A day set by hours that ends inside a period: that period at its full length, and where the day could end instead. */
export interface EndClash {
  end: string;
  period: number;
  periodStart: string;
  periodEnd: string;
  periodMinutes: number;
  /** End where that period would start (none when it is the first: the day would have no period). */
  earlier: string | null;
  /** End where that period ends. */
  later: string;
}

/**
 * Where a day set by hours does not line up with whole periods: a lunch that starts inside a period, or else the day's end inside one.
 * Allowed (2026-12-19: fully custom timing), only said. Said only once the hours themselves are right; nothing when every period fits.
 */
export function hoursClash(hours: Hours, schoolPeriod: number): { lunch: BreakClash | null; end: EndClash | null } {
  const none = { lunch: null, end: null };
  if (hoursBasics(hours)) return none;
  const length = lengthOf(hours, schoolPeriod);
  const to = clockToMinutes(hours.end)!;
  const { slots, clashes } = generateDay({ start: hours.start, periodMinutes: length, periodLengths: hours.periodLengths, periods: MAX_PERIODS, assemblyMinutes: hours.assemblyMinutes ?? 0, arrivalMinutes: hours.arrivalMinutes, lunchStart: hours.lunchStart, lunchEnd: hours.lunchEnd, breakStart: null, breakEnd: null });
  const lunch = clashes.find((c) => c.kind === "lunch" && (clockToMinutes(c.periodStart) ?? 0) < to) ?? null;
  if (lunch) return { lunch, end: null };
  let period = 0;
  for (const s of slots) {
    if (s.kind !== "period") continue;
    period += 1;
    const opens = clockToMinutes(s.start) ?? 0;
    const closes = clockToMinutes(s.end) ?? 0;
    if (opens < to && to < closes) return { lunch: null, end: { end: hours.end, period, periodStart: s.start, periodEnd: s.end, periodMinutes: length, earlier: period > 1 ? s.start : null, later: s.end } };
  }
  return none;
}

/** "Period 5 is 20 min because the department ends at 12:00 PM." */
export function endMessage(clash: EndClash): string {
  const left = (clockToMinutes(clash.end) ?? 0) - (clockToMinutes(clash.periodStart) ?? 0);
  if (left < MIN_PERIOD_MINUTES && clash.earlier) return `The last period runs to ${clock12(clash.end)}, when classes end.`;
  return `Period ${clash.period} is ${formatMinutes(left)} because classes end at ${clock12(clash.end)}.`;
}

/** The first thing wrong with the hours, said before anything is sent: the hours themselves, then the rows they make. */
export function hoursProblem(hours: Hours, periodMinutes: number): string | undefined {
  const basic = hoursBasics(hours);
  if (basic) return basic;
  const rows = hoursRows(hours, periodMinutes);
  if (!rows) return "These hours are too short for a period";
  // The day saved ends with its last period: with short periods the most a day may have is over before the end typed, and a lunch at the very end has
  // nothing after it. Said (2026-12-29), not saved with another end than the one typed.
  const last = rows[rows.length - 1].end;
  if (last !== hours.end) return `The last period ends at ${clock12(last)}, so classes cannot end at ${clock12(hours.end)}. End them at ${clock12(last)}, or change the periods or the lunch`;
  return slotProblems(rows)[0]?.message;
}

/** What a department starts from when it is given a timing of its own: the school's usual day, as the kind of numbers the department is set with. */
export function startingSetup(departmentName: string, usual: DaySetup): DeptSetup {
  if (!isHoursDepartment(departmentName)) return { kind: "periods", setup: { ...usual } };
  const hours: Hours = { ...hoursFromRows(generateDay(usual).slots), periodMinutes: usual.periodMinutes, periodLengths: usual.periodLengths };
  if (!usual.periodLengths) delete hours.periodLengths;
  return { kind: "hours", hours };
}

/**
 * What a department has now: its own timing read back (its numbers for a department set by periods, its hours for Pre-Primary), or, when
 * it has none (a holiday with no period is none), the school's usual day as the kind of numbers it is set with. `stored` says which.
 */
export function storedSetup(department: { id: string; name: string }, schedules: readonly Schedule[], usual: DaySetup): { stored: boolean; setup: DeptSetup } {
  const stored = schedules.some((s) => s.departmentId === department.id && s.slots.some((slot) => slot.kind === "period"));
  if (!stored) return { stored, setup: startingSetup(department.name, usual) };
  return {
    stored,
    setup: isHoursDepartment(department.name) ? { kind: "hours", hours: hoursFromRows(departmentRows(schedules, department.id)) } : { kind: "periods", setup: readWeek(schedules, department.id).plan.usual },
  };
}

/** The rows of the day these numbers make (`periodMinutes` is the school's; hours use it). Empty when they make no day. */
export function deptRows(setup: DeptSetup, periodMinutes: number): Slot[] {
  return setup.kind === "periods" ? generateDay(setup.setup).slots : (hoursRows(setup.hours, periodMinutes) ?? []);
}

export function deptProblem(setup: DeptSetup, periodMinutes: number): string | undefined {
  return setup.kind === "periods" ? dayProblem(setup.setup, "department") : hoursProblem(setup.hours, periodMinutes);
}

/** The day in a few words: with its periods when it is set by periods, only the hours (and the lunch) when it is set by hours. */
export function deptSummary(setup: DeptSetup, periodMinutes: number): string {
  if (setup.kind === "periods") return rowsSummary(generateDay(setup.setup).slots);
  const rows = deptRows(setup, periodMinutes);
  return rows.length === 0 ? "Set the hours" : daySummaryOf(rows);
}
