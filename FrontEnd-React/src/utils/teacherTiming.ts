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
/** "Wednesday", or "Wednesday in Week 4" for a lesson of a week with its own timetable. */
const dayIn = (day: number, week?: number | null) => `${DAY_NAMES[day]}${week ? ` in Week ${week}` : ""}`;

export function teacherLessonProblems(form: Span & { days: number[] }, lessonHours: readonly LessonHours[]): { start: string | null; end: string | null } {
  const comes = at(form.start);
  const leaves = at(form.end);
  let start: string | null = null;
  let end: string | null = null;
  for (const hours of lessonHours) {
    if (!form.days.includes(hours.day)) continue;
    const first = at(hours.first.start)!;
    const last = at(hours.last.end)!;
    if (start === null && comes !== null && comes > first) {
      start = `${hours.first.teacher} has ${hours.first.label} on ${dayIn(hours.day, hours.first.week)} from ${clock12(hours.first.start)}: set the coming time before ${clock12(hours.first.start)}, or take that period out of the timetable`;
    }
    if (end === null && leaves !== null && leaves < last) {
      end = `${hours.last.teacher} has ${hours.last.label} on ${dayIn(hours.day, hours.last.week)} till ${clock12(hours.last.end)}: set the leaving time after ${clock12(hours.last.end)}, or take that period out of the timetable`;
    }
  }
  return { start, end };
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
