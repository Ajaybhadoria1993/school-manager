import type { SpecialFeesStudent } from "../types";
import { formatDay } from "./academicYear";
import { rupees } from "./fees";

/** With more students (or people to choose from) than this there is a search. */
export const SEARCH_FROM = 8;
/** More payment days than this are counted, not named. */
const NAMED_DAYS = 4;
/** "10 Apr 2027" without its year: the days are all of one session. */
const shortDay = (day: string) => formatDay(day).replace(/ \d{4}$/, "");

/** What a student has of their own, each in a few words. */
export function ownThings({ own, concession, days, total }: Pick<SpecialFeesStudent, "own" | "concession" | "days" | "total">): string[] {
  const things: string[] = [];
  if (own) things.push(total === 0 && !concession ? "Pays no fees" : "Own fees");
  if (concession) {
    const { mode, value, on } = concession;
    things.push(`${mode === "percent" ? `${value}%` : rupees(value)} concession${on.length > 0 ? ` on ${on.join(", ")}` : ""}`);
  }
  if (days.length > 0) things.push(days.length > NAMED_DAYS ? `Pays in ${days.length} instalments on own days` : `Pays on ${days.map(shortDay).join(", ")}`);
  return things;
}

/** What the class pays, said beside what the student pays. */
export const besideClass = ({ classTotal, total }: Pick<SpecialFeesStudent, "classTotal" | "total">): string =>
  classTotal === null ? "Class fees not set yet" : classTotal === total ? "Same as the class" : `Class fees ${rupees(classTotal)}`;

/** The students whose name, admission number, class or special fees have these words ("sibling", "5 A"). */
export function findSpecial(items: SpecialFeesStudent[], text: string): SpecialFeesStudent[] {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return items;
  return items.filter((x) => [x.name, x.admissionNumber, x.classLabel, ...ownThings(x), x.concession?.reason ?? ""].some((words) => words.toLowerCase().includes(wanted)));
}
