import { clock12 } from "./clock";
import { DAY_NAMES } from "../constants/timetable";
import type { LessonHours } from "../types";
import { clockToMinutes } from "./timings";

/** How far from the school's time a teacher's time is taken to be a slip (a wrong AM / PM, a wrong hour). */
const FAR_MINUTES = 120;

type Span = { start: string; end: string };
const at = (value: string) => clockToMinutes(value);

/**
 * What the teacher timing window says about the times typed (2026-12-04). Only warnings: the school may mean it. Against the department's class
 * time on the days chosen (leaving before the classes end, coming after they start), and against a time very far from the school's.
 */
export function teacherTimingWarnings(form: Span & { days: number[] }, department: string, classHours: (Span & { day: number })[], school: Span, skip: { start?: boolean; end?: boolean } = {}): string[] {
  const here = classHours.filter((h) => form.days.includes(h.day));
  const found: string[] = [];
  const comes = at(form.start);
  if (comes !== null) {
    const first = [...here].sort((a, b) => a.start.localeCompare(b.start))[0];
    const schoolStarts = at(school.start)!;
    if (schoolStarts - comes > FAR_MINUTES) found.push(`Comes at ${clock12(form.start)}, far before the school starts (${clock12(school.start)}). Check the time.`);
    else if (first && comes > at(first.start)!) {
      if (!skip.start) found.push(`Comes at ${clock12(form.start)}, but ${department} classes start at ${clock12(first.start)}.`);
    }
    else if (!first && comes - schoolStarts > FAR_MINUTES) found.push(`Comes at ${clock12(form.start)}, far after the school starts (${clock12(school.start)}). Check the time.`);
  }
  const leaves = at(form.end);
  if (leaves !== null) {
    const last = [...here].sort((a, b) => b.end.localeCompare(a.end))[0];
    const schoolEnds = at(school.end)!;
    if (leaves - schoolEnds > FAR_MINUTES) found.push(`Leaves at ${clock12(form.end)}, far after the school ends (${clock12(school.end)}). Check the time.`);
    else if (last && leaves < at(last.end)!) {
      if (!skip.end) found.push(`Leaves at ${clock12(form.end)}, but ${department} classes run till ${clock12(last.end)}.`);
    }
    else if (!last && schoolEnds - leaves > FAR_MINUTES) found.push(`Leaves at ${clock12(form.end)}, far before the school ends (${clock12(school.end)}). Check the time.`);
  }
  return found;
}

/**
 * A lesson of a teacher left outside the teacher timing (2026-12-24, owner), in any week (2026-12-25): the first such lesson, on a day chosen, for
 * each of coming and leaving: who has it, in which class, when. The server says the same words when it refuses; the box "Change it anyway" keeps the
 * time all the same (2026-12-25, the owner: "checkbox ho ki change karna hi hai, bas accidentally click na ho").
 */
/** Days in words, runs of three or more as a span: "Monday to Saturday", "Monday and Wednesday" (the server's `dayRange`). */
function dayRange(days: readonly number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${DAY_NAMES[sorted[i]]} to ${DAY_NAMES[sorted[j]]}`);
    else for (let k = i; k <= j; k += 1) parts.push(DAY_NAMES[sorted[k]]);
    i = j + 1;
  }
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

type Edge = LessonHours["first"];

/**
 * Every day a teacher's period is left outside, said at once (2026-12-25, owner: "Monday" alone sent the head round six times): "Gita Sharma has
 * Class 1 till 12:45 PM on Monday to Saturday: set the leaving time after 12:45 PM, or take those periods out of the timetable". The same teacher,
 * class, time and week once with its days; several joined with "; "; the limit is the latest (leaving) or the earliest (coming). The server's words.
 */
function lessonSentence(found: { day: number; lesson: Edge }[], what: "comes" | "leaves"): string {
  const clockOf = (l: Edge) => (what === "leaves" ? l.end : l.start);
  const groups = new Map<string, { lesson: Edge; days: number[] }>();
  for (const { day, lesson } of found) {
    const key = `${lesson.teacher}|${lesson.label}|${clockOf(lesson)}|${lesson.week ?? 1}`;
    const group = groups.get(key) ?? { lesson, days: [] };
    group.days.push(day);
    groups.set(key, group);
  }
  const parts = [...groups.values()].map(({ lesson, days }) => `${lesson.teacher} has ${lesson.label} ${what === "leaves" ? "till" : "from"} ${clock12(clockOf(lesson))} on ${dayRange(days)}${lesson.week ? ` in Week ${lesson.week}` : ""}`);
  const limits = found.map(({ lesson }) => clockOf(lesson)).sort();
  const limit = clock12(what === "leaves" ? limits[limits.length - 1] : limits[0]);
  const those = found.length === 1 ? "that period" : "those periods";
  return what === "leaves"
    ? `${parts.join("; ")}: set the leaving time after ${limit}, or take ${those} out of the timetable`
    : `${parts.join("; ")}: set the coming time before ${limit}, or take ${those} out of the timetable`;
}

export function teacherLessonProblems(form: Span & { days: number[] }, lessonHours: readonly LessonHours[]): { start: string | null; end: string | null } {
  const comes = at(form.start);
  const leaves = at(form.end);
  const here = lessonHours.filter((h) => form.days.includes(h.day));
  const early = comes === null ? [] : here.filter((h) => comes > at(h.first.start)!).map((h) => ({ day: h.day, lesson: h.first }));
  const late = leaves === null ? [] : here.filter((h) => leaves < at(h.last.end)!).map((h) => ({ day: h.day, lesson: h.last }));
  return { start: early.length > 0 ? lessonSentence(early, "comes") : null, end: late.length > 0 ? lessonSentence(late, "leaves") : null };
}

/** The department's usual school day: the hours most of its days have (a short Saturday is not it); the school's when it has no class yet. */
export function usualClassHours(classHours: readonly (Span & { day: number })[], school: Span): Span {
  const counted = new Map<string, { span: Span; n: number }>();
  for (const h of classHours) {
    const key = `${h.start}-${h.end}`;
    counted.set(key, { span: { start: h.start, end: h.end }, n: (counted.get(key)?.n ?? 0) + 1 });
  }
  return [...counted.values()].sort((a, b) => b.n - a.n)[0]?.span ?? school;
}
