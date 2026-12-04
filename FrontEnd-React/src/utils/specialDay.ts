import type { CalendarEvent, SpecialDay } from "../types";
import { shortDay } from "./calendar";

/** "Classes 08:30 to 11:00", or "No classes". */
const classHours = (day: Pick<SpecialDay, "slots">) => (day.slots.length === 0 ? "No classes" : `Classes ${day.slots[0].start} to ${day.slots[day.slots.length - 1].end}`);
const programWords = (day: Pick<SpecialDay, "activity">) => (day.activity ? `${day.activity.name} ${day.activity.start} to ${day.activity.end}` : null);
const payWords = (day: Pick<SpecialDay, "payment">) =>
  day.payment ? `Pay ₹${day.payment.amount.toLocaleString("en-IN")} for ${day.payment.purpose}${day.payment.dueDate ? ` by ${shortDay(day.payment.dueDate)}` : ""}` : null;

/** The classes and the program in one line: "No classes · Annual function 09:00 to 12:00". */
export const specialSummary = (day: Pick<SpecialDay, "slots" | "activity">) => [classHours(day), programWords(day)].filter(Boolean).join(" · ");

/** Everything of a special day, line by line: for whom and the classes, the program, the money to bring, the note. */
export function specialDetails(day: SpecialDay): string[] {
  const forWhom = day.classIds.length === 0 ? "Whole school" : day.classNames.join(", ");
  return [`${forWhom} · ${classHours(day)}`, programWords(day), payWords(day), day.note ?? null].filter((line): line is string => Boolean(line));
}

/** The special days as entries of the calendar, beside its holidays and events. */
export const specialEntries = (days: readonly SpecialDay[]): CalendarEvent[] =>
  days.map((d) => ({ id: d.id, title: d.title, kind: "special", startDate: d.date, endDate: d.endDate, note: null, source: "school", special: d }));
