import { DAYS, MAX_BREAK_MINUTES, MAX_LUNCH_MINUTES, MAX_PERIODS, MAX_PERIOD_MINUTES, MAX_SLOTS, MIN_PERIOD_MINUTES, type ScheduleScope, type SlotKind } from "../constants";
import { clock12 } from "../time";

/**
 * The rules of a school's timings, with no database in them: which timing a class follows on a day, whether two timings can both be
 * true, and whether the rows of one day make sense. The service saves, these decide. (The browser has the same rules in its own
 * helper to say what is wrong before anything is sent; this is the one that counts.)
 */

/** One row of a day: a period, the lunch, or another break. Times are minutes after midnight. */
export interface Slot {
  kind: SlotKind;
  /** What the row is called ("Assembly", "Library"); empty for a plain "Period 3". */
  label: string;
  start: number;
  end: number;
  /** A period cut short by a lunch or a break: the minutes it is meant to have, so it is not read back as a time of its own. */
  fullMinutes?: number;
}

/** One timing of the school: the days it runs on, the classes it is for, and the rows of its day. */
export interface ScheduleRule {
  id: string;
  name: string;
  /** 1 = Monday ... 7 = Sunday. */
  days: number[];
  scope: ScheduleScope;
  classIds: string[];
  slots: Slot[];
  /** A department's own timing (its `classIds` are the department's classes when the rules were read). */
  departmentId?: string | null;
}

/** Stands for a class the school does not have yet, so two timings for "all classes" clash even in a school with no class. */
export const FUTURE_CLASS = "*";

/** Whether a timing is for this class. */
export function appliesTo(schedule: Pick<ScheduleRule, "scope" | "classIds">, classId: string): boolean {
  if (schedule.scope === "only") return schedule.classIds.includes(classId);
  if (schedule.scope === "except") return !schedule.classIds.includes(classId);
  return true;
}

/**
 * The more particular timing wins: one made for named classes (a class's own day) beats a department's, and a department's beats the
 * school's (a timing for all classes, or for all but some). Two at the same level on one day are a clash.
 */
const specificity = (schedule: Pick<ScheduleRule, "scope" | "departmentId">) => (schedule.scope !== "only" ? 1 : schedule.departmentId ? 2 : 3);

/**
 * The timing a class follows on a day: the one that covers the day and the class, a timing made for the class first. Null when none does,
 * or when the one that does has no periods (a department's holiday, which beats the school's timing): the class has no school that day.
 */
export function resolveSchedule<T extends ScheduleRule>(schedules: readonly T[], classId: string, day: number): T | null {
  const candidates = schedules.filter((s) => s.days.includes(day) && appliesTo(s, classId));
  if (candidates.length === 0) return null;
  const top = Math.max(...candidates.map(specificity));
  // Two at the top would be a clash (refused when saved); the first by id keeps the answer the same every time.
  const winner = candidates.filter((s) => specificity(s) === top).sort((a, b) => a.id.localeCompare(b.id))[0];
  return winner.slots.some((s) => s.kind === "period") ? winner : null;
}

export interface PeriodSpan {
  /** 1, 2, 3 ... in the order of the day. */
  period: number;
  label: string;
  start: number;
  end: number;
}

/** The periods of a day (not the breaks), numbered from 1 in the order of the day. */
export function periodsOf(schedule: Pick<ScheduleRule, "slots">): PeriodSpan[] {
  let n = 0;
  const out: PeriodSpan[] = [];
  for (const slot of schedule.slots) {
    if (slot.kind !== "period") continue;
    n += 1;
    out.push({ period: n, label: slot.label || `Period ${n}`, start: slot.start, end: slot.end });
  }
  return out;
}

/** How many periods a class has on each day it has school, in the order of the week. */
export function weekPeriods(schedules: readonly ScheduleRule[], classId: string): { day: number; periods: number }[] {
  const week: { day: number; periods: number }[] = [];
  for (const day of DAYS) {
    const schedule = resolveSchedule(schedules, classId, day);
    if (schedule) week.push({ day, periods: periodsOf(schedule).length });
  }
  return week;
}

export interface Clash {
  classId: string;
  day: number;
  first: string;
  second: string;
}

/**
 * The (class, day) pairs that two timings both claim at the same level: two for all classes, two made for the same class. A timing for the
 * class and one for all classes do not clash (the class's own wins). `classIds` are the school's classes.
 */
export function clashes(schedules: readonly ScheduleRule[], classIds: readonly string[]): Clash[] {
  const found: Clash[] = [];
  for (const classId of [...classIds, FUTURE_CLASS]) {
    for (const day of DAYS) {
      const covering = schedules.filter((s) => s.days.includes(day) && appliesTo(s, classId));
      if (covering.length < 2) continue;
      const top = Math.max(...covering.map(specificity));
      const same = covering.filter((s) => specificity(s) === top);
      if (same.length >= 2) found.push({ classId, day, first: same[0].name, second: same[1].name });
    }
  }
  return found;
}

export interface SlotProblem {
  /** "slots" for the day as a whole, "slots.3.end" for a box of the fourth row. */
  path: string;
  message: string;
}

/** Whether the rows of one day make sense: at least a period, each row has some length, they follow each other, one lunch. */
export function slotProblems(slots: readonly Slot[]): SlotProblem[] {
  const found: SlotProblem[] = [];
  const periods = slots.filter((s) => s.kind === "period").length;
  if (periods === 0) found.push({ path: "slots", message: "Add at least one period" });
  if (periods > MAX_PERIODS) found.push({ path: "slots", message: `Up to ${MAX_PERIODS} periods in a day` });
  if (slots.length > MAX_SLOTS) found.push({ path: "slots", message: `Up to ${MAX_SLOTS} rows in a day` });

  let lunches = 0;
  slots.forEach((slot, i) => {
    if (slot.kind === "lunch") {
      lunches += 1;
      if (lunches > 1) found.push({ path: `slots.${i}.kind`, message: "A day has one lunch break" });
    }
    const length = slot.end - slot.start;
    if (length <= 0) {
      found.push({ path: `slots.${i}.end`, message: "The end must be after the start" });
      return;
    }
    if (slot.kind === "period" && (length < MIN_PERIOD_MINUTES || length > MAX_PERIOD_MINUTES)) {
      found.push({ path: `slots.${i}.end`, message: `A period lasts ${MIN_PERIOD_MINUTES} to ${MAX_PERIOD_MINUTES} minutes` });
    } else if (slot.kind === "lunch" && length > MAX_LUNCH_MINUTES) {
      found.push({ path: `slots.${i}.end`, message: `A lunch lasts up to ${MAX_LUNCH_MINUTES} minutes` });
    } else if (slot.kind !== "period" && length > MAX_BREAK_MINUTES) {
      found.push({ path: `slots.${i}.end`, message: `A break lasts up to ${MAX_BREAK_MINUTES} minutes` });
    }
    const above = slots[i - 1];
    if (above && slot.start < above.end) {
      found.push({ path: `slots.${i}.start`, message: `Starts before the row above ends (${clock12(above.end)})` });
    }
  });
  return found;
}

/** One day of a class's or a department's own timing that goes outside the school's hours (2026-12-24, owner: "school time ke andar hi class timing"). A later
 * end is not one since 2026-12-29 (owner: "school end time class ke end period ke hisaab se rahe"): the school ends with its last class (`schoolSpan`). */
export interface OutsideSchool {
  /** The timing (rule) it is in. */
  id: string;
  name: string;
  day: number;
  /** Starts before the school does, or has school on a day the school is closed. */
  kind: "start" | "closed";
  /** The timing's own hours. */
  own: { start: number; end: number };
  /** When its first period starts (an assembly may come before it). */
  classes: number;
  /** The school's hours that day; null when the school is closed. */
  school: { start: number; end: number } | null;
}

const spanOfRows = (slots: readonly Slot[]) => ({ start: Math.min(...slots.map((s) => s.start)), end: Math.max(...slots.map((s) => s.end)) });

/**
 * Every day of a timing made for named classes (a class's own, a department's) that starts before the school's own day or is on none of its days: the school's day is the
 * timing for all classes on that weekday (`FUTURE_CLASS`). A holiday (no periods) is never outside. The school's own timings, and a timing for all
 * but some classes, are the school's day and are not checked.
 */
export function outsideSchool(rules: readonly ScheduleRule[]): OutsideSchool[] {
  const found: OutsideSchool[] = [];
  for (const rule of rules) {
    if (rule.scope !== "only" || !rule.slots.some((s) => s.kind === "period")) continue;
    const mine = spanOfRows(rule.slots);
    const classes = Math.min(...rule.slots.filter((s) => s.kind === "period").map((s) => s.start));
    for (const day of rule.days) {
      const school = resolveSchedule(rules, FUTURE_CLASS, day);
      const hours = school ? spanOfRows(school.slots) : null;
      if (!hours) found.push({ id: rule.id, name: rule.name, day, kind: "closed", own: mine, classes, school: null });
      else if (mine.start < hours.start) found.push({ id: rule.id, name: rule.name, day, kind: "start", own: mine, classes, school: hours });
    }
  }
  return found;
}

/**
 * When the school runs on a weekday: from the first start to the LAST end of its own day and of every class's (`classIds`, the active ones), so a class
 * with more periods makes the school end later (2026-12-29, owner). Null when nobody has school.
 */
export function schoolSpan(rules: readonly ScheduleRule[], classIds: readonly string[], day: number): { start: number; end: number } | null {
  const spans = [FUTURE_CLASS, ...classIds].flatMap((id) => {
    const schedule = resolveSchedule(rules, id, day);
    return schedule ? [spanOfRows(schedule.slots)] : [];
  });
  return spans.length > 0 ? { start: Math.min(...spans.map((s) => s.start)), end: Math.max(...spans.map((s) => s.end)) } : null;
}

/**
 * The words for one of them, said of `who` ("Class 5", "Pre-Primary"). The day is named only when the school's hours differ from day to day. The
 * browser says the same (`outsideSchoolProblem`).
 */
export function outsideSchoolMessage(o: OutsideSchool, who: string, dayNames: readonly string[], varies: boolean): string {
  if (!o.school) return `${who} has school on ${dayNames[o.day]}, but the school is closed that day`;
  // The page's box says when the first period starts, so an assembly that alone is too early is named.
  const early = o.classes < o.school.start ? `${who} starts at ${clock12(o.classes)}` : `${who}'s assembly starts at ${clock12(o.own.start)}`;
  return `${early}, but ${varies ? `on ${dayNames[o.day]} ` : ""}the school starts at ${clock12(o.school.start)}. Change ${who}'s time, or the school's time in Usual Timings`;
}
