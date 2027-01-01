/**
 * What a paper is out of, and the parts it is split into in the exam timetable (English of 100: Written 70, Oral 30). The school writes the total and the other parts; the first
 * part is what is left of the total, never typed (2027-01-01, the owner: "oral 30 ka kar du to written 70 ka hoga, usse zyada nahi"). Each part is in marks or a grade
 * (the owner: "written marks ho, oral grade ho"); with the first one a grade there is no total to leave anything of, and the numbers typed add up to it.
 * Two or more parts, or none (the paper is one box).
 */
import type { OtherDay, PaperPart } from "../types";
import { shortDay } from "./calendar";
import { clock12 } from "./clock";

export const MAX_PAPER_PARTS = 6;
export const MAX_PART_NAME = 20;

/** One line as it is typed: the marks stay text while they are written. */
export interface DraftPart {
  name: string;
  marks: string;
  /** Takes a grade only (no marks to add up). */
  grade: boolean;
  /** The day it is held on, when it is not the paper's (2027-01-01, the owner: the practical can be on another day); "" says it is put back with the paper. */
  date?: string;
  /** Its own time, when it is not the paper's; "" says it is put back to the paper's. */
  startTime?: string;
  endTime?: string;
}

const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export const draftPartsOf = (parts: readonly PaperPart[] | undefined): DraftPart[] => (parts ?? []).map((p) => ({ name: p.name, marks: p.max === null ? "" : String(p.max), grade: p.max === null, ...(p.date ? { date: p.date } : {}), ...(p.startTime && p.endTime ? { startTime: p.startTime, endTime: p.endTime } : {}) }));

/** The parts of a paper that are held on another day. */
export const otherDaysOf = (parts: readonly PaperPart[] | undefined): OtherDay[] => (parts ?? []).flatMap((p) => (p.date ? [{ name: p.name, date: p.date }] : []));

/** The part that is what is left of the total: the first one, when it is in marks; else -1. */
export const restAt = (parts: readonly DraftPart[]) => (parts.length > 0 && !parts[0].grade ? 0 : -1);

/** Given only as a grade: every part is, or the one box. */
export const onlyGrade = (byGrade: boolean, parts: readonly DraftPart[]) => (parts.length > 0 ? parts.every((p) => p.grade) : byGrade);

const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);
const others = (parts: readonly DraftPart[]) => parts.filter((p, i) => !p.grade && i !== restAt(parts));
const sumOf = (parts: readonly DraftPart[]) => others(parts).reduce((a, p) => a + (whole(p.marks) || 0), 0);

/** What the paper is out of: the total that is typed, or what the parts come to when the first is a grade; "" when that is nothing. */
export const totalText = (total: string, parts: readonly DraftPart[]): string => (parts.length > 0 && restAt(parts) < 0 ? String(sumOf(parts) || "") : total);

/** What is left for that part; null while there is no total. */
export const restOf = (total: string, parts: readonly DraftPart[]): number | null => (restAt(parts) < 0 || Number.isNaN(whole(total)) ? null : whole(total) - sumOf(parts));

/** The parts take the whole total or more: said at once, before Save. */
export function overTotal(total: string, parts: readonly DraftPart[]): string | undefined {
  const left = restOf(total, parts);
  if (left === null || left >= 1) return undefined;
  return left < 0 ? `These come to ${sumOf(parts)}: the paper is of ${whole(total)}` : `Nothing is left for ${parts[restAt(parts)].name.trim() || "the first part"}`;
}

/** The first thing wrong with the marks and the parts, or undefined. No marks at all is fine: whoever enters the marks says what they are out of. */
export function marksProblem(total: string, parts: readonly DraftPart[]): string | undefined {
  const outOf = totalText(total, parts);
  if (outOf.trim() !== "" && !(whole(outOf) >= 1 && whole(outOf) <= 1000)) return "Marks are 1 to 1000";
  if (parts.length === 0) return undefined;
  if (parts.some((p) => p.name.trim() === "")) return "Name every part";
  const twice = parts.find((p, i) => parts.findIndex((x) => keyOf(x.name) === keyOf(p.name)) !== i);
  if (twice) return `${twice.name.trim()} is in this paper twice`;
  if (restAt(parts) >= 0 && total.trim() === "") return "Write the total marks";
  const empty = others(parts).find((p) => !(whole(p.marks) >= 1));
  if (empty) return `Write the marks of ${empty.name.trim()}`;
  return overTotal(total, parts);
}

/** What is sent: the parts with their marks (null for a grade), or the one number. */
export const marksBody = (total: string, parts: readonly DraftPart[]): { maxMarks?: number | null; parts: PaperPart[] } =>
  parts.length === 0
    ? { maxMarks: total.trim() === "" ? null : Number(total), parts: [] }
    : { parts: parts.map((p, i) => ({ name: p.name.trim().replace(/\s+/g, " "), max: p.grade ? null : i === restAt(parts) ? restOf(total, parts) : Number(p.marks), ...(p.date === undefined ? {} : { date: p.date || null }), ...(p.startTime === undefined ? {} : { startTime: p.startTime || null, endTime: p.endTime || null }) })) };

/** What a date sheet says under Marks: "100", "Grade" for a subject given as a grade, a dash while nobody said. */
export const outOfText = (p: { maxMarks: number | null; gradeOnly?: boolean }): string => (p.gradeOnly ? "Grade" : p.maxMarks === null ? "–" : String(p.maxMarks));

const USUAL = ["Oral", "Practical", "Project"];
/** One more part, in marks or a grade as the subject is: the first one splits the paper into Written and Oral; the names can be typed over. */
export function withPart(parts: readonly DraftPart[], grade = false): DraftPart[] {
  const now = parts.length > 0 ? [...parts] : [{ name: "Written", marks: "", grade }];
  return [...now, { name: USUAL.find((name) => !now.some((p) => keyOf(p.name) === keyOf(name))) ?? "", marks: "", grade }];
}

/** Without one of them; a part alone is no split. */
export const withoutPart = (parts: readonly DraftPart[], at: number): DraftPart[] => (parts.length <= 2 ? [] : parts.filter((_, i) => i !== at));

/** "Written 40 · Oral 10 (20 Jan, 12:00 PM) · Rhymes (grade)": a paper's lines in a few words; empty when it has none. All of them grades: the names, since "Grade" stands above them. */
export const partsText = (parts: readonly PaperPart[] | undefined): string => (parts ?? []).map((p, _i, all) => (p.max === null ? (all.every((x) => x.max === null) ? p.name : `${p.name} (grade)`) : `${p.name} ${p.max}`) + (p.date || p.startTime ? ` (${[p.date && shortDay(p.date), p.startTime && clock12(p.startTime)].filter(Boolean).join(", ")})` : "")).join(" · ");
