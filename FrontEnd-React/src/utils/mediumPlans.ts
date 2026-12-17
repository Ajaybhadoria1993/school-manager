import { span12 } from "./clock";
import { CLASS_LEVELS, MAX_SENIOR_STREAMS, MAX_STREAM_NAME, boardLabel, formatClassRange } from "../constants/schoolOptions";
import type { BoardDraft, BoardEntry, MediumPlan, MediumPlanDraft, PlanClass } from "../types";
import { DEFAULT_SETUP, daysLabel, describeDay, formatMinutes, generateDay, setupFromSlots, setupProblems, slotProblems, visibleClash, type DaySetup } from "./timings";

/**
 * Onboarding asks each medium of each board for its own classes (with sections and seats, and a class per stream in 11 and 12) and its own
 * timing, which is what the school is built from when it is approved. The server checks the same things (onboarding/schemas/mediumPlan).
 */

const FIRST_DAYS = [1, 2, 3, 4, 5, 6];
const FIRST_SECTIONS = 1;
const FIRST_SEATS = 40;
/**
 * A class starts with up to four sections; one section is shown as "No section" (the class is not split). A section holds up to 200 seats
 * and a class up to 2000 in all (the server checks the same).
 */
export const MAX_SECTIONS = 4;
export const MAX_SEATS = 200;
export const MAX_CLASS_SEATS = 2000;

const levelIndex = (level: string) => CLASS_LEVELS.indexOf(level as (typeof CLASS_LEVELS)[number]);
const classNameOf = (level: string) => (Number.isNaN(Number(level)) ? level : `Class ${level}`);

/**
 * The classes of a range, in teaching order; nothing until both ends are chosen, or for a range that runs backwards. Class 11 and 12 are
 * never plain classes: they appear only as one class per stream, once the streams are chosen.
 */
export function plannedClassNames(lowest: string, highest: string, streams: readonly string[]): string[] {
  const from = levelIndex(lowest);
  const to = levelIndex(highest);
  if (from < 0 || to < from) return [];
  return CLASS_LEVELS.slice(from, to + 1).flatMap((level) => (level === "11" || level === "12" ? streams.map((s) => `${classNameOf(level)} ${s}`) : [classNameOf(level)]));
}

/** Streams only mean something for a range that reaches Class 11. */
export const hasSeniorClasses = (highest: string) => levelIndex(highest) >= levelIndex("11");

export const emptyPlan = (medium: string): MediumPlanDraft => ({ medium, lowestClass: "", highestClass: "", seniorStreams: [], classes: [], days: [...FIRST_DAYS], usual: { ...DEFAULT_SETUP }, saturday: null });

/** The rows of the plan's classes as they are now: what was typed for a class that is still there is kept. */
function withRows(plan: MediumPlanDraft): MediumPlanDraft {
  const typed = new Map(plan.classes.map((c) => [c.name, c]));
  return { ...plan, classes: plannedClassNames(plan.lowestClass, plan.highestClass, plan.seniorStreams).map((name) => typed.get(name) ?? { name, sections: FIRST_SECTIONS, seats: FIRST_SEATS }) };
}

export function setClassRange(plan: MediumPlanDraft, lowestClass: string, highestClass: string): MediumPlanDraft {
  return withRows({ ...plan, lowestClass, highestClass, seniorStreams: hasSeniorClasses(highestClass) ? plan.seniorStreams : [] });
}

export const setStreams = (plan: MediumPlanDraft, seniorStreams: string[]): MediumPlanDraft => withRows({ ...plan, seniorStreams });

/** A stream's name as it is kept: trimmed, one space between words. */
export const cleanStreamName = (name: string) => name.trim().replace(/\s+/g, " ");

/** Why a name cannot be added as a stream (the words under the box), or null when it can. `existing` are the streams the medium already has. */
export function streamProblem(name: string, existing: readonly string[]): string | null {
  const clean = cleanStreamName(name);
  if (clean.length < 2) return "Name the stream.";
  if (clean.length > MAX_STREAM_NAME) return `A stream's name is up to ${MAX_STREAM_NAME} letters.`;
  if (!/^[A-Za-z0-9][A-Za-z0-9 &.,'()/+-]*$/.test(clean)) return "Use letters and numbers in a stream's name.";
  const same = existing.find((s) => s.toLowerCase() === clean.toLowerCase());
  if (same) return `${same} is already there.`;
  if (existing.length >= MAX_SENIOR_STREAMS) return `A medium can run up to ${MAX_SENIOR_STREAMS} streams.`;
  return null;
}

/** One more stream, as a class of its own in 11 and 12. A name that cannot be added changes nothing (the plan itself comes back). */
export const addStream = (plan: MediumPlanDraft, name: string): MediumPlanDraft =>
  streamProblem(name, plan.seniorStreams) ? plan : setStreams(plan, [...plan.seniorStreams, cleanStreamName(name)]);

export const removeStream = (plan: MediumPlanDraft, name: string): MediumPlanDraft =>
  setStreams(plan, plan.seniorStreams.filter((s) => s.toLowerCase() !== name.toLowerCase()));

/** The seats of a class in all: its sections times their seats, or its own seats when it has no sections. */
export const classSeats = (row: PlanClass) => (row.sections > 0 ? row.sections * row.seats : row.seats);

/** How many sections a class is split into: a class with one (or none) is not split, so it counts as no section. */
const splitSections = (row: PlanClass) => (row.sections > 1 ? row.sections : 0);

/** The classes, the sections and the seats of a whole plan, added up. */
export const planTotals = (plan: MediumPlanDraft) => ({
  classes: plan.classes.length,
  sections: plan.classes.reduce((n, c) => n + splitSections(c), 0),
  seats: plan.classes.reduce((n, c) => n + classSeats(c), 0),
});

/** The same sections, or the same seats, for every class. */
export const setAllClasses = (plan: MediumPlanDraft, values: { sections?: number; seats?: number }): MediumPlanDraft => ({ ...plan, classes: plan.classes.map((c) => ({ ...c, ...values })) });

/** A room number is up to 6 digits, and seats up to 3 (the server checks the same room rule). */
export const MAX_ROOM = 6;
export const MAX_SEAT_DIGITS = 3;
/** What a room box keeps of what is typed: its digits, 6 at most. */
export const roomDigits = (text: string) => text.replace(/\D/g, "").slice(0, MAX_ROOM);

/**
 * Room numbers counted up from the first: "101" gives 101, 102, 103; "Room 12" gives "Room 12", "Room 13"; a leading zero is kept ("A-009"
 * gives "A-009", "A-010"). Null when the first has no number at its end to count from.
 */
export function roomSequence(first: string, count: number): string[] | null {
  const found = /^(.*?)(\d+)$/.exec(first.trim());
  if (!found) return null;
  const [, text, digits] = found;
  return Array.from({ length: count }, (_, i) => `${text}${String(Number(digits) + i).padStart(digits.length, "0")}`);
}

/**
 * "Quick Fill: apply the same settings to all": the same sections and/or seats for every class, and, when a first room is given, the rooms
 * counted up from it, one for each class that has sections (a class with none has no room to give). What is not given stays as it was.
 */
export function quickFill(plan: MediumPlanDraft, values: { sections?: number; seats?: number; firstRoom?: string }): MediumPlanDraft {
  const filled = plan.classes.map((c) => ({ ...c, ...(values.sections !== undefined ? { sections: values.sections } : {}), ...(values.seats !== undefined ? { seats: values.seats } : {}) }));
  const rooms = values.firstRoom?.trim() ? roomSequence(values.firstRoom, filled.filter((c) => c.sections > 0).length) : null;
  let next = 0;
  return { ...plan, classes: filled.map((c) => (rooms && c.sections > 0 ? { ...c, room: rooms[next++] } : c)) };
}

const ORDINAL = ["th", "st", "nd", "rd"];
/** "10" is "10th", "1" is "1st"; "Nursery" stays "Nursery". */
export function ordinalLevel(level: string): string {
  const n = Number(level);
  if (!Number.isInteger(n) || level.trim() === "") return level;
  const tens = n % 100;
  return `${n}${ORDINAL[tens >= 11 && tens <= 13 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
}

/** "Nursery to 10th": the range of a medium as the heading of Class Sections says it; "" until both ends are chosen. */
export function rangeText(lowest: string, highest: string): string {
  if (!lowest || !highest || levelIndex(lowest) > levelIndex(highest)) return "";
  return lowest === highest ? ordinalLevel(lowest) : `${ordinalLevel(lowest)} to ${ordinalLevel(highest)}`;
}

/** "Nursery, LKG, UKG, Class 1 to 10": the classes a range makes, with the numbered ones as a run. Streams of 11 and 12 are not listed. */
export function classRangeSummary(lowest: string, highest: string): string {
  const from = levelIndex(lowest);
  const to = levelIndex(highest);
  if (from < 0 || to < from) return "";
  const parts: string[] = [];
  const numbers: number[] = [];
  const flush = () => {
    if (numbers.length > 0) parts.push(numbers.length === 1 ? `Class ${numbers[0]}` : `Class ${numbers[0]} to ${numbers[numbers.length - 1]}`);
    numbers.length = 0;
  };
  for (const level of CLASS_LEVELS.slice(from, to + 1)) {
    if (Number.isNaN(Number(level))) {
      flush();
      parts.push(level);
    } else numbers.push(Number(level));
  }
  flush();
  return parts.join(", ");
}

/** One plan for each medium of the board, in the same order: the ones already filled in are kept, a new medium starts empty. */
export const syncPlans = (plans: readonly MediumPlanDraft[], mediums: readonly string[]): MediumPlanDraft[] => mediums.map((medium) => plans.find((p) => p.medium === medium) ?? emptyPlan(medium));

/**
 * What is wrong with a day's numbers. A lunch or a short break that starts in the middle of a period is refused here too, as on the timings
 * page (2026-12-17, the owner: every period the same length): the screen's warning has to be fixed before Save & Continue.
 */
function dayProblem(setup: DaySetup): string | null {
  const first = setupProblems(setup)[0];
  if (first) return first;
  const clash = visibleClash(setup);
  if (clash) return `Fix the warning above: ${clash.what} starts in the middle of Period ${clash.period}, so every period cannot be ${formatMinutes(clash.periodMinutes)}.`;
  return slotProblems(generateDay(setup).slots)[0]?.message ?? null;
}

/** What is wrong with a plan, by the name of the box it is about (`prefix` is "boards.0.plans.1"). */
export function planErrors(plan: MediumPlanDraft, prefix: string): Record<string, string> {
  const found: Record<string, string> = {};
  if (!plan.lowestClass) found[`${prefix}.lowestClass`] = "Choose the first class.";
  if (!plan.highestClass) found[`${prefix}.highestClass`] = "Choose the last class.";
  if (plan.lowestClass && plan.highestClass && levelIndex(plan.lowestClass) > levelIndex(plan.highestClass)) found[`${prefix}.highestClass`] = "The last class cannot be lower than the first class.";
  if (plan.seniorStreams.length > MAX_SENIOR_STREAMS) found[`${prefix}.seniorStreams`] = `A medium can run up to ${MAX_SENIOR_STREAMS} streams.`;
  if (plan.lowestClass && hasSeniorClasses(plan.highestClass) && plan.seniorStreams.length === 0) found[`${prefix}.seniorStreams`] = "Choose the streams of Class 11 and 12.";
  plan.classes.forEach((c, i) => {
    if (!Number.isInteger(c.sections) || c.sections < 0 || c.sections > MAX_SECTIONS) found[`${prefix}.classes.${i}.sections`] = `Up to ${MAX_SECTIONS}`;
    const seats = `${prefix}.classes.${i}.seats`;
    if (!Number.isInteger(c.seats) || c.seats < 1) found[seats] = "Enter the seats";
    else if (c.sections === 0 && c.seats > MAX_CLASS_SEATS) found[seats] = `Up to ${MAX_CLASS_SEATS} seats`;
    else if (c.sections > 0 && c.seats > MAX_SEATS) found[seats] = c.sections > 1 ? `Up to ${MAX_SEATS} seats in a section` : `Up to ${MAX_SEATS} seats`;
    else if (c.sections > 0 && c.sections * c.seats > MAX_CLASS_SEATS) found[seats] = `A class holds up to ${MAX_CLASS_SEATS} seats in all`;
    if (!/^[0-9]{0,6}$/.test((c.room ?? "").trim())) found[`${prefix}.classes.${i}.room`] = `The room number is up to ${MAX_ROOM} digits`;
  });
  if (plan.days.length === 0) found[`${prefix}.week.days`] = "Choose the days school is open.";
  const usual = dayProblem(plan.usual);
  if (usual) found[`${prefix}.week.usual`] = usual;
  if (plan.saturday && plan.days.includes(6)) {
    const saturday = dayProblem(plan.saturday);
    if (saturday) found[`${prefix}.week.saturday`] = saturday;
  }
  return found;
}

export const planToApi = (plan: MediumPlanDraft): MediumPlan => ({
  medium: plan.medium,
  lowestClass: plan.lowestClass,
  highestClass: plan.highestClass,
  seniorStreams: plan.seniorStreams,
  // A room is sent only when one was typed: an empty box is no room.
  classes: plan.classes.map(({ room, ...row }) => (room?.trim() ? { ...row, room: room.trim() } : row)),
  week: { days: plan.days, usual: generateDay(plan.usual).slots, saturday: plan.saturday && plan.days.includes(6) ? generateDay(plan.saturday).slots : null },
});

export const planFromApi = (plan: MediumPlan): MediumPlanDraft => ({
  medium: plan.medium,
  lowestClass: plan.lowestClass,
  highestClass: plan.highestClass,
  seniorStreams: [...plan.seniorStreams],
  // Saved before the limits changed: no section is one section on the screen, and more than four become four.
  classes: plan.classes.map((c) => ({ ...c, sections: Math.min(MAX_SECTIONS, Math.max(1, c.sections)) })),
  days: [...plan.week.days],
  usual: setupFromSlots(plan.week.usual),
  saturday: plan.week.saturday ? setupFromSlots(plan.week.saturday) : null,
});

/** A saved board as the form holds it. A board saved before plans existed starts with an empty plan for each medium. */
export const boardFromApi = (entry: BoardEntry): BoardDraft => ({ ...entry, plans: syncPlans((entry.plans ?? []).map(planFromApi), entry.mediums) });

export const boardToApi = (entry: BoardDraft): BoardEntry => ({ ...entry, plans: entry.plans.map(planToApi) });

/** "1 to 7 · 8:00 AM to 2:00 PM · Mon to Sat": a medium in one line, for the screens that read it back. */
export function planSummary(plan: MediumPlan): string {
  const { start, end } = describeDay(plan.week.usual);
  return [formatClassRange(plan.lowestClass, plan.highestClass), start && end ? span12({ start, end }) : "", daysLabel(plan.week.days)].filter(Boolean).join(" · ");
}

/** Every medium of the school in one line each: what a screen that reads the form back shows. */
export function planLines(boards: readonly BoardEntry[]): { label: string; summary: string }[] {
  return boards.flatMap((entry) => (entry.plans ?? []).map((plan) => ({ label: `${boards.length > 1 ? `${boardLabel(entry)} · ` : ""}${plan.medium} Medium`, summary: planSummary(plan) })));
}

/** What the review of the form says about one medium: its classes, sections and seats added up, its days and its timing. */
export interface PlanFacts {
  /** "Pre-Nursery to 12th". */
  range: string;
  classes: number;
  sections: number;
  seats: number;
  /** How many classes were given a room. */
  rooms: number;
  streams: string[];
  /** "Mon to Sat". */
  days: string;
  /** "8:30 AM to 2:20 PM" for the usual day; "" when the day has no rows. */
  timing: string;
  /** Saturday's own timing, when it has one and Saturday is a school day; otherwise "". */
  saturday: string;
}

const dayText = (slots: readonly { start: string; end: string }[]) => {
  const { start, end } = describeDay(slots as Parameters<typeof describeDay>[0]);
  return start && end ? span12({ start, end }) : "";
};

export function planFacts(plan: MediumPlan): PlanFacts {
  return {
    range: rangeText(plan.lowestClass, plan.highestClass),
    classes: plan.classes.length,
    sections: plan.classes.reduce((n, c) => n + splitSections(c), 0),
    seats: plan.classes.reduce((n, c) => n + classSeats(c), 0),
    rooms: plan.classes.filter((c) => c.sections > 0 && (c.room ?? "").trim() !== "").length,
    streams: [...plan.seniorStreams],
    days: daysLabel(plan.week.days),
    timing: dayText(plan.week.usual),
    saturday: plan.week.saturday && plan.week.days.includes(6) ? dayText(plan.week.saturday) : "",
  };
}
