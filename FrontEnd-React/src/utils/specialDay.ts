import { clock12 } from "./clock";
import type { CalendarEvent, SpecialDay } from "../types";

/** "Classes 08:30 to 11:00", or "No classes". */
const classHours = (day: Pick<SpecialDay, "slots">) => (day.slots.length === 0 ? "No classes" : `Classes ${clock12(day.slots[0].start)} to ${clock12(day.slots[day.slots.length - 1].end)}`);
const programWords = (day: Pick<SpecialDay, "activity">) => (day.activity ? `${day.activity.name} ${clock12(day.activity.start)} to ${clock12(day.activity.end)}` : null);

/** The classes and the program in one line: "No classes · Annual function 09:00 to 12:00". */
export const specialSummary = (day: Pick<SpecialDay, "slots" | "activity">) => [classHours(day), programWords(day)].filter(Boolean).join(" · ");

/** Everything of a special day, line by line: for whom and the classes, the program, the note. (Money to bring is an event's since 2026-12-07: Events & functions.) */
export function specialDetails(day: SpecialDay): string[] {
  const forWhom = day.classIds.length === 0 ? "Whole school" : day.classNames.join(", ");
  return [`${forWhom} · ${classHours(day)}`, programWords(day), day.note ?? null].filter((line): line is string => Boolean(line));
}

/** The special days as entries of the calendar, beside its holidays and events. */
export const specialEntries = (days: readonly SpecialDay[]): CalendarEvent[] =>
  days.map((d) => ({ id: d.id, title: d.title, kind: "special", startDate: d.date, endDate: d.endDate, note: null, source: "school", special: d }));
