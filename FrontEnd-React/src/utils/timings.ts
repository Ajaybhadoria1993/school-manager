import { clock12 } from "./clock";
import { DAY_SHORT, MAX_BREAK_MINUTES, MAX_LUNCH_MINUTES, MAX_PERIODS, MAX_PERIOD_MINUTES, MIN_PERIOD_MINUTES, TIME_MESSAGE } from "../constants/timetable";
import type { Slot } from "../types";

/**
 * The school's day: how a head's few numbers (when school starts, how long a period is, how many, the lunch) become the rows of a
 * timing, how the rows are read back into those numbers to change them, and the checks the server makes, said before anything is sent.
 * Times are "HH:MM" on the screen and minutes after midnight in here.
 */

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "08:30" -> 510; null for anything that is not a time of day. */
export function clockToMinutes(clock: string): number | null {
  const match = CLOCK.exec(clock.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 510 -> "08:30". */
export function minutesToClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** A time of day moved by some minutes ("08:30" + 60 = "09:30"); null when it is not a time, or would leave the day (before 00:00, after 23:59). */
export function shiftClock(clock: string, delta: number): string | null {
  const minutes = clockToMinutes(clock);
  if (minutes === null) return null;
  const moved = minutes + delta;
  return moved < 0 || moved > 1439 ? null : minutesToClock(moved);
}

/** What the head tells: the day's numbers. */
export interface DaySetup {
  /** When school starts (the gates open): the first row of the day. */
  start: string;
  periodMinutes: number;
  periods: number;
  /**
   * Periods with a time of their own (2026-12-19, owner: fully custom timing): minutes by period number (1 is the first). A period not named
   * here lasts `periodMinutes`; missing when none has its own.
   */
  periodLengths?: Record<number, number>;
  /** An assembly or prayer before the first period; 0 for none. */
  assemblyMinutes: number;
  /**
   * Time to come in after school starts, before the assembly and the first period (2026-11-22, user: school at 8:00, classes from 8:20, so
   * everyone is in first). A row of its own, "Arrival"; missing or 0 for none, so classes start when school does (after the assembly).
   */
  arrivalMinutes?: number;
  /** The lunch, the same for every class: from when to when; null for a day without one. */
  lunchStart: string | null;
  lunchEnd: string | null;
  /** One short break, at its own time like the lunch (from when to when); null for a day without one. */
  breakStart: string | null;
  breakEnd: string | null;
}

/** What the row of time to come in, before the assembly and the first period, is called. */
export const ARRIVAL_LABEL = "Arrival";

/**
 * The "Arrival" row: kept in the rows (it holds when school starts) but not drawn as a box or a band (2026-11-22, user: "arrival wala section hatao,
 * zaruri nahi"): the School time and Class time figures say it.
 */
/** What the short break's row is called. */
export const SHORT_BREAK_LABEL = "Short break";
export const isArrival = (slot: { kind: string; label?: string | null }): boolean => slot.kind === "break" && slot.label === ARRIVAL_LABEL;
export const withoutArrival = <T extends { kind: string; label?: string | null }>(slots: readonly T[]): T[] => slots.filter((s) => !isArrival(s));

/** When the first period starts: school's start, then the time to come in and the assembly. Null when the start is not a time or classes would leave the day. */
export function classesStart(setup: DaySetup): string | null {
  const opens = clockToMinutes(setup.start);
  if (opens === null) return null;
  const at = opens + (setup.arrivalMinutes ?? 0) + setup.assemblyMinutes;
  return at < 0 || at > 1439 ? null : minutesToClock(at);
}

/**
 * A class's or a department's day whose FIRST PERIOD starts at `clock` (2026-12-29, owner: "Class starts me period 1 wala time dikhe, assembly wala
 * nahi"): its assembly keeps its minutes and comes before it. As it was when the assembly would then start before midnight.
 */
export function withClassesAt<T extends { start: string; assemblyMinutes?: number }>(day: T, clock: string): T {
  const start = shiftClock(clock, -(day.assemblyMinutes ?? 0));
  return start === null ? day : { ...day, start };
}

/** When the classes of a day start: its first period, not the assembly before it. */
export const firstPeriodAt = (slots: readonly Slot[]): string | null => slots.find((s) => s.kind === "period")?.start ?? null;

/** The day with this much time to come in (none kept as no key, so a day without it reads as it always did). */
export function withArrival(setup: DaySetup, minutes: number): DaySetup {
  const next: DaySetup = { ...setup, arrivalMinutes: minutes };
  if (minutes === 0) delete next.arrivalMinutes;
  return next;
}

/**
 * Whose day the boxes are (2026-12-29, owner: "yaha school end nahi, class end karo"): only the Usual Timings tab sets when the SCHOOL starts and ends;
 * a class's or a department's window sets its own, inside the school's, and says so in its names and messages.
 */
export type DayOf = "school" | "class" | "department";

/** The names of a day's boxes, and how a message calls whose day it is ("school", "the class"). Only the school has "Classes start" beside its start. */
export const DAY_WORDS: Record<DayOf, { starts: string; ends: string; time: string; who: string }> = {
  school: { starts: "School starts", ends: "School ends", time: "School time", who: "school" },
  class: { starts: "Class starts", ends: "Class ends", time: "Class time", who: "the class" },
  department: { starts: "Department class starts", ends: "Department class ends", time: "Department time", who: "the department" },
};

/**
 * A day with one start (2026-12-29, owner: "First period starts hatao, Class starts hi rahe"): a class's or a department's window has no time to come in,
 * so a day that has one (the school's, or an older one of its own) starts where that time ends. Its assembly and its periods stay where they are.
 */
export function withoutComingIn<T extends { start: string; arrivalMinutes?: number }>(day: T): T {
  const start = day.arrivalMinutes ? shiftClock(day.start, day.arrivalMinutes) : null;
  if (start === null) return day;
  const next = { ...day, start };
  delete next.arrivalMinutes;
  return next;
}

export const DEFAULT_SETUP: DaySetup = { start: "08:30", periodMinutes: 40, periods: 8, assemblyMinutes: 0, lunchStart: "10:30", lunchEnd: "11:00", breakStart: null, breakEnd: null };

/** A length of time in words: "40 min", "1 hr", "1 hr 30 min". */
export function formatMinutes(total: number): string {
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

const row = (kind: Slot["kind"], label: string, start: number, end: number): Slot => ({ kind, label, start: minutesToClock(start), end: minutesToClock(end) });

/** A row without the length it was cut from: it is as long as its times say. */
export const wholeRow = ({ kind, label, start, end }: Slot): Slot => ({ kind, label, start, end });

/** A break at its own time (the lunch, the short break): the periods fit round it. */
interface Fixed {
  kind: "lunch" | "break";
  label: string;
  /** How the notes call it: "lunch", "the short break". */
  what: string;
  start: number;
  end: number;
}

/** A break that is on and makes sense (both times, the end after the start); anything else is no break. */
function fixedBreak(kind: Fixed["kind"], label: string, what: string, from: string | null, to: string | null): Fixed[] {
  const start = from ? clockToMinutes(from) : null;
  const end = to ? clockToMinutes(to) : null;
  return start !== null && end !== null && end > start ? [{ kind, label, what, start, end }] : [];
}

/**
 * A period that a break (the lunch, the short break) cuts short: it starts inside the period. Allowed (2026-12-19, owner: fully custom
 * timing; it used to be refused): the pages say it and offer to move the break to where that period would end (`moveTo`, the break keeping
 * its length).
 */
export interface BreakClash {
  kind: "lunch" | "break";
  /** "lunch", "the short break". */
  what: string;
  /** The number of the period it would cut (1 is the first). */
  period: number;
  /** That period at its full length. */
  periodStart: string;
  periodEnd: string;
  periodMinutes: number;
  /** When the break starts now. */
  breakStart: string;
  /** Where it goes, later, so the period keeps its length: at that period's end. */
  moveTo: { start: string; end: string };
  /** Or earlier: where that period would start (none for the first period: a break does not come before it). */
  earlier: { start: string; end: string } | null;
}

/**
 * The rows of a day from the head's numbers: periods one after another (each of `periodMinutes`, or its own length), an assembly first, and the lunch and the short
 * break each at their own time (the periods fit round them, in the order of their times). A period that would run into a break is cut to
 * end where it starts (and said in `clashes`); a gap too small for a period before it is
 * a short break. Every such decision is said in `notes`; the rows can be changed after, one by one.
 */
export function generateDay(setup: DaySetup): { slots: Slot[]; notes: string[]; clashes: BreakClash[]; endsNextDay: string | null } {
  const slots: Slot[] = [];
  const notes: string[] = [];
  const clashes: BreakClash[] = [];
  const start = clockToMinutes(setup.start) ?? 510;
  // A break that is over before school starts is no part of the day (`setupProblems` says it): it is not put before the first period.
  const pending = [...fixedBreak("lunch", "Lunch", "lunch", setup.lunchStart, setup.lunchEnd), ...fixedBreak("break", SHORT_BREAK_LABEL, "the short break", setup.breakStart, setup.breakEnd)]
    .filter((b) => b.end > start)
    .sort((a, b) => a.start - b.start);
  let cursor = start;
  let periodNo = 0;

  // Time to come in, then the assembly, then the first period (a negative time is a mistake `setupProblems` says; nothing is made of it here).
  const arrival = Math.max(0, setup.arrivalMinutes ?? 0);
  if (arrival > 0) {
    slots.push(row("break", ARRIVAL_LABEL, cursor, cursor + arrival));
    cursor += arrival;
  }
  if (setup.assemblyMinutes > 0) {
    slots.push(row("break", "Assembly", cursor, cursor + setup.assemblyMinutes));
    cursor += setup.assemblyMinutes;
  }

  while (periodNo < setup.periods) {
    const next = pending[0];
    if (next && cursor >= next.start) {
      // The break is next: at its own time (or straight after what ran over it).
      const at = Math.max(cursor, next.start);
      if (cursor > next.start) notes.push(`${next.what[0].toUpperCase()}${next.what.slice(1)} starts at ${clock12(minutesToClock(at))}, after the periods before it.`);
      slots.push(row(next.kind, next.label, at, at + (next.end - next.start)));
      cursor = at + (next.end - next.start);
      pending.shift();
      continue;
    }
    const length = setup.periodLengths?.[periodNo + 1] ?? setup.periodMinutes;
    const end = cursor + length;
    if (next && end > next.start) {
      const gap = next.start - cursor;
      if (gap >= MIN_PERIOD_MINUTES) {
        periodNo += 1;
        slots.push({ ...row("period", "", cursor, next.start), fullMinutes: length });
        notes.push(`Period ${periodNo} is cut to ${gap} minutes so that ${next.what} starts at ${clock12(minutesToClock(next.start))}.`);
        const breakMinutes = next.end - next.start;
        clashes.push({
          kind: next.kind,
          what: next.what,
          period: periodNo,
          periodStart: minutesToClock(cursor),
          periodEnd: minutesToClock(Math.min(end, 1439)),
          periodMinutes: length,
          breakStart: minutesToClock(next.start),
          moveTo: { start: minutesToClock(Math.min(end, 1439)), end: minutesToClock(Math.min(end + breakMinutes, 1439)) },
          earlier: periodNo > 1 ? { start: minutesToClock(cursor), end: minutesToClock(Math.min(cursor + breakMinutes, 1439)) } : null,
        });
      } else if (gap > 0) {
        slots.push(row("break", SHORT_BREAK_LABEL, cursor, next.start));
        notes.push(`The ${gap} minutes left before ${next.what} are a break.`);
      }
      cursor = next.start;
      continue;
    }
    periodNo += 1;
    slots.push(row("period", "", cursor, end));
    cursor = end;
  }

  // A day that runs past midnight (school set to start at 9 PM, say): the rows after 11:59 PM are not times of a day, so they are not made (they
  // read as "-1395 min" and empty boxes); `setupProblems` says when the day would end instead (2026-12-25, owner).
  const endsNextDay = cursor > 1439 ? minutesToClock(cursor % 1440) : null;
  if (endsNextDay) {
    const fits = slots.findIndex((s) => clockToMinutes(s.end) === null);
    if (fits >= 0) slots.splice(fits);
  }
  // A period cut by a break that then has no row (it was the last period) is as long as it is: nothing would cut it when read back.
  const last = slots[slots.length - 1];
  if (last?.fullMinutes) slots[slots.length - 1] = wholeRow(last);
  for (const left of pending) {
    const noun = left.what.startsWith("the ") ? left.what : `the ${left.what}`;
    notes.push(`${noun[0].toUpperCase()}${noun.slice(1)} (${clock12(minutesToClock(left.start))} to ${clock12(minutesToClock(left.end))}) comes after the last period, so no ${left.label.toLowerCase()} row was added.`);
  }
  return { slots, notes, clashes, endsNextDay };
}

/** The first break of a day that starts inside a period (it would cut that period short), or null. */
export const breakClash = (setup: DaySetup): BreakClash | null => generateDay(setup).clashes[0] ?? null;

/** The clash the screen says (with its way out): only once the break times themselves are right (an overlap or a missing time is said first). */
export const visibleClash = (setup: DaySetup): BreakClash | null => (setupProblems(setup).length === 0 ? breakClash(setup) : null);

/** "Period 3 is 25 min because lunch starts at 10:15 AM." */
export function clashMessage(clash: BreakClash): string {
  const left = (clockToMinutes(clash.breakStart) ?? 0) - (clockToMinutes(clash.periodStart) ?? 0);
  return `Period ${clash.period} is ${formatMinutes(left)} because ${clash.what} starts at ${clock12(clash.breakStart)}.`;
}

/** One pair of times (a lunch, a short break) moved together; both stay as they are when either would leave the day. */
function shiftPair(from: string | null, to: string | null, delta: number): [string | null, string | null] {
  if (from === null || to === null) return [from, to];
  const a = shiftClock(from, delta);
  const b = shiftClock(to, delta);
  return a !== null && b !== null ? [a, b] : [from, to];
}

/** A day's lunch and short break moved by some minutes, the start left as it is (the start is what the head just changed). */
export function shiftBreaks(setup: DaySetup, delta: number): DaySetup {
  const [lunchStart, lunchEnd] = shiftPair(setup.lunchStart, setup.lunchEnd, delta);
  const [breakStart, breakEnd] = shiftPair(setup.breakStart, setup.breakEnd, delta);
  return { ...setup, lunchStart, lunchEnd, breakStart, breakEnd };
}

/**
 * One period given a time of its own (the usual length takes its own away). A lunch or short break after that period moves by the same minutes,
 * so it stays after the same period; a period cut short by a break is measured as it is on the day, so the break ends up right after it.
 */
export function withPeriodLength(setup: DaySetup, period: number, minutes: number): DaySetup {
  const slot = generateDay(setup).slots.filter((s) => s.kind === "period")[period - 1];
  if (!slot) return setup;
  const from = clockToMinutes(slot.start) ?? 0;
  const to = clockToMinutes(slot.end) ?? 0;
  const delta = minutes - (to - from);
  const move = (a: string | null, b: string | null) => (a !== null && (clockToMinutes(a) ?? 0) >= to ? shiftPair(a, b, delta) : [a, b]);
  const [lunchStart, lunchEnd] = move(setup.lunchStart, setup.lunchEnd);
  const [breakStart, breakEnd] = move(setup.breakStart, setup.breakEnd);
  const lengths = { ...setup.periodLengths };
  if (minutes === setup.periodMinutes) delete lengths[period];
  else lengths[period] = minutes;
  const next: DaySetup = { ...setup, periodLengths: lengths, lunchStart, lunchEnd, breakStart, breakEnd };
  if (Object.keys(lengths).length === 0) delete next.periodLengths;
  return next;
}

/** A whole day moved by some minutes: the start, the lunch and the short break; the length of a period and how many stay. Null when any of it would leave the day. */
export function shiftSetup(setup: DaySetup, delta: number): DaySetup | null {
  const start = shiftClock(setup.start, delta);
  if (start === null) return null;
  const moved = shiftBreaks({ ...setup, start }, delta);
  const same = (a: string | null, b: string | null) => a === b;
  // A break that did not move (it would have left the day) means the day cannot move as a whole.
  const stuck = (setup.lunchStart !== null && same(setup.lunchStart, moved.lunchStart)) || (setup.breakStart !== null && same(setup.breakStart, moved.breakStart));
  return delta !== 0 && stuck ? null : moved;
}

/**
 * The head's numbers behind a day's rows, to change them: the start, the usual length of a period (the most common one), the lunch, the time to
 * come in ("Arrival", the first row) and an assembly before the first period, and the short breaks. A new timing starts from the usual day.
 */
export function setupFromSlots(slots: readonly Slot[]): DaySetup {
  if (slots.length === 0) return { ...DEFAULT_SETUP };
  const minutes = slots.map((s) => ({ ...s, from: clockToMinutes(s.start) ?? 0, to: clockToMinutes(s.end) ?? 0 }));
  const periods = minutes.filter((s) => s.kind === "period");
  const lengths = new Map<number, number>();
  // A period cut short by a break counts as the length it is meant to have: it is cut again when the rows are made.
  const lengthOf = (p: (typeof periods)[number]) => p.fullMinutes ?? p.to - p.from;
  for (const p of periods) lengths.set(lengthOf(p), (lengths.get(lengthOf(p)) ?? 0) + 1);
  const usual = [...lengths].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? DEFAULT_SETUP.periodMinutes;

  const setup: DaySetup = { start: slots[0].start, periodMinutes: usual, periods: periods.length, assemblyMinutes: 0, lunchStart: null, lunchEnd: null, breakStart: null, breakEnd: null };
  const own = periods.flatMap((p, i) => (lengthOf(p) !== usual ? [[i + 1, lengthOf(p)] as const] : []));
  if (own.length > 0) setup.periodLengths = Object.fromEntries(own);
  let seen = 0;
  // A few minutes left before the lunch or the short break are a break the page made itself (`generateDay`). Beside a real short break it is not the
  // one that was set (2026-12-29): read as that, the real one was lost and the periods after it moved when the timing was opened and saved again.
  const isLeft = (i: number, length: number) => length < MIN_PERIOD_MINUTES && slots[i + 1] !== undefined && slots[i + 1].kind !== "period";
  const firstPeriod = slots.findIndex((s) => s.kind === "period");
  // Before the first period only a row that says it is the short break is one: the others are the time to come in and the assembly.
  const breaks = minutes.flatMap((s, i) => (s.kind === "break" && (i > firstPeriod || s.label === SHORT_BREAK_LABEL) ? [{ i, left: isLeft(i, s.to - s.from) }] : []));
  const shortBreak = (breaks.find((b) => !b.left) ?? breaks[0])?.i;
  minutes.forEach((s, i) => {
    if (s.kind === "period") seen += 1;
    // Only one short break is kept.
    else if (i === shortBreak) {
      setup.breakStart = s.start;
      setup.breakEnd = s.end;
    } else if (s.kind === "lunch") {
      setup.lunchStart = s.start;
      setup.lunchEnd = s.end;
    } else if (i === 0 && seen === 0 && s.label === ARRIVAL_LABEL) setup.arrivalMinutes = s.to - s.from;
    // The assembly: the first row, or the one straight after the time to come in.
    else if (seen === 0 && s.label !== SHORT_BREAK_LABEL && (i === 0 || (i === 1 && setup.arrivalMinutes))) setup.assemblyMinutes = s.to - s.from;
  });
  return setup;
}

/**
 * What is wrong with a day's numbers, said before anything is sent: a lunch or a short break that is on needs both its times and the end
 * after the start, and the two cannot share time (one ending as the other starts is fine).
 */
export function setupProblems(setup: DaySetup, of: DayOf = "school"): string[] {
  const found: string[] = [];
  const { who } = DAY_WORDS[of];
  // A day past midnight is said first (2026-12-25, owner: School starts set to PM by mistake read "Enter a time like 8:30 AM").
  const endsNextDay = generateDay(setup).endsNextDay;
  if (endsNextDay) found.push(`${of === "school" ? "The school day" : "The day"} runs past midnight, to ${clock12(endsNextDay)}. Start ${who} earlier or have fewer periods`);
  // Classes typed before school starts (and its assembly): the earliest they can start, in words.
  const opens = clockToMinutes(setup.start);
  if ((setup.arrivalMinutes ?? 0) < 0 && opens !== null) {
    const earliest = minutesToClock(Math.min(opens + setup.assemblyMinutes, 1439));
    found.push(setup.assemblyMinutes > 0 ? `Classes can start at ${clock12(earliest)} at the earliest: ${who} starts at ${clock12(setup.start)}, then the ${formatMinutes(setup.assemblyMinutes)} assembly` : `Classes can start at ${clock12(setup.start)} at the earliest, when ${who} starts`);
  }
  // Too long between the start and the first period (2026-12-29, owner): "A break lasts up to 60 minutes" was said, with the short break off.
  const firstAt = classesStart(setup);
  if ((setup.arrivalMinutes ?? 0) > MAX_BREAK_MINUTES && opens !== null && firstAt !== null) {
    const apart = formatMinutes((clockToMinutes(firstAt) ?? 0) - opens);
    found.push(`Classes start at ${clock12(firstAt)}, ${apart} after ${who} starts at ${clock12(setup.start)}. Keep them within ${formatMinutes(MAX_BREAK_MINUTES + setup.assemblyMinutes)}`);
  }
  const spans: { name: string; start: number; end: number }[] = [];
  for (const [name, from, to] of [
    ["lunch", setup.lunchStart, setup.lunchEnd],
    ["short break", setup.breakStart, setup.breakEnd],
  ] as const) {
    if (from === null && to === null) continue;
    const start = from ? clockToMinutes(from) : null;
    const end = to ? clockToMinutes(to) : null;
    if (start === null || end === null) found.push(`Enter the ${name} times`);
    else if (end <= start) found.push(`The ${name} must end after it starts`);
    else if (name === "lunch" && end - start > MAX_LUNCH_MINUTES) found.push(`The lunch lasts up to ${MAX_LUNCH_MINUTES} minutes`);
    else if (name === "short break" && end - start > MAX_BREAK_MINUTES) found.push(`The short break lasts up to ${MAX_BREAK_MINUTES} minutes`);
    else if (opens !== null && end <= opens) found.push(`The ${name} is before ${who} starts at ${clock12(setup.start)}`);
    else spans.push({ name, start, end });
  }
  if (spans.length === 2 && spans[0].start < spans[1].end && spans[1].start < spans[0].end) found.push("The short break and the lunch overlap");
  return found;
}

/** How a day reads on a card: the first and last time, how many periods, the lunch. */
export function describeDay(slots: readonly Slot[]): { start: string | null; end: string | null; periods: number; lunch: { start: string; end: string } | null } {
  const lunch = slots.find((s) => s.kind === "lunch");
  return {
    start: slots[0]?.start ?? null,
    end: slots[slots.length - 1]?.end ?? null,
    periods: slots.filter((s) => s.kind === "period").length,
    lunch: lunch ? { start: lunch.start, end: lunch.end } : null,
  };
}

export interface SlotProblem {
  /** "slots" for the day as a whole, "slots.3.end" for a box of the fourth row. */
  path: string;
  message: string;
}

/** The server's checks of a day's rows (backend scheduleRules.ts slotProblems), in its words. */
export function slotProblems(slots: readonly Slot[]): SlotProblem[] {
  const found: SlotProblem[] = [];
  const periods = slots.filter((s) => s.kind === "period").length;
  if (periods === 0) found.push({ path: "slots", message: "Add at least one period" });
  if (periods > MAX_PERIODS) found.push({ path: "slots", message: `Up to ${MAX_PERIODS} periods in a day` });

  let lunches = 0;
  let above: number | null = null;
  slots.forEach((slot, i) => {
    const start = clockToMinutes(slot.start);
    const end = clockToMinutes(slot.end);
    if (start === null) found.push({ path: `slots.${i}.start`, message: TIME_MESSAGE });
    if (end === null) found.push({ path: `slots.${i}.end`, message: TIME_MESSAGE });
    if (slot.kind === "lunch") {
      lunches += 1;
      if (lunches > 1) found.push({ path: `slots.${i}.kind`, message: "A day has one lunch break" });
    }
    if (start === null || end === null) {
      above = end ?? above;
      return;
    }
    const length = end - start;
    if (length <= 0) found.push({ path: `slots.${i}.end`, message: "The end must be after the start" });
    else if (slot.kind === "period" && (length < MIN_PERIOD_MINUTES || length > MAX_PERIOD_MINUTES)) {
      found.push({ path: `slots.${i}.end`, message: `A period lasts ${MIN_PERIOD_MINUTES} to ${MAX_PERIOD_MINUTES} minutes` });
    } else if (slot.kind === "lunch" && length > MAX_LUNCH_MINUTES) {
      found.push({ path: `slots.${i}.end`, message: `A lunch lasts up to ${MAX_LUNCH_MINUTES} minutes` });
    } else if (slot.kind !== "period" && length > MAX_BREAK_MINUTES) {
      found.push({ path: `slots.${i}.end`, message: `A break lasts up to ${MAX_BREAK_MINUTES} minutes` });
    }
    if (length > 0 && above !== null && start < above) found.push({ path: `slots.${i}.start`, message: `Starts before the row above ends (${clock12(minutesToClock(above))})` });
    above = end;
  });
  return found;
}

/** "Mon to Fri", "Mon, Wed, Sat": the days of a timing in a few words. */
export function daysLabel(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) return "No days";
  if (sorted.length === 7) return "Every day";
  const consecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);
  if (consecutive && sorted.length > 2) return `${DAY_SHORT[sorted[0]]} to ${DAY_SHORT[sorted[sorted.length - 1]]}`;
  return sorted.map((d) => DAY_SHORT[d]).join(", ");
}
