import { clockToMinutes } from "./timings";

/** How far from the school's time a teacher's time is taken to be a slip (a wrong AM / PM, a wrong hour). */
const FAR_MINUTES = 120;

type Span = { start: string; end: string };

/**
 * What the teacher timing window says about the times typed (2026-12-04). Only warnings: the school may mean it. Against the department's class
 * time on the days chosen (leaving before the classes end, coming after they start), and against a time very far from the school's.
 */
export function teacherTimingWarnings(form: Span & { days: number[] }, department: string, classHours: (Span & { day: number })[], school: Span): string[] {
  const at = (value: string) => clockToMinutes(value);
  const here = classHours.filter((h) => form.days.includes(h.day));
  const found: string[] = [];
  const comes = at(form.start);
  if (comes !== null) {
    const first = [...here].sort((a, b) => a.start.localeCompare(b.start))[0];
    const schoolStarts = at(school.start)!;
    if (schoolStarts - comes > FAR_MINUTES) found.push(`Comes at ${form.start}, far before the school starts (${school.start}). Check the time.`);
    else if (first && comes > at(first.start)!) found.push(`Comes at ${form.start}, but ${department} classes start at ${first.start}.`);
    else if (!first && comes - schoolStarts > FAR_MINUTES) found.push(`Comes at ${form.start}, far after the school starts (${school.start}). Check the time.`);
  }
  const leaves = at(form.end);
  if (leaves !== null) {
    const last = [...here].sort((a, b) => b.end.localeCompare(a.end))[0];
    const schoolEnds = at(school.end)!;
    if (leaves - schoolEnds > FAR_MINUTES) found.push(`Leaves at ${form.end}, far after the school ends (${school.end}). Check the time.`);
    else if (last && leaves < at(last.end)!) found.push(`Leaves at ${form.end}, but ${department} classes run till ${last.end}.`);
    else if (!last && schoolEnds - leaves > FAR_MINUTES) found.push(`Leaves at ${form.end}, far before the school ends (${school.end}). Check the time.`);
  }
  return found;
}
