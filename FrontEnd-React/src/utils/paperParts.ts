/**
 * The lines a paper is split into in the exam timetable (2026-12-23, the owner: "written, oral, rhymes ... kuch bhi, sab dynamic"): the school names each one and says what
 * it is out of, or that it takes a grade only. Two or more, or none (the paper is one box). The server says the same words.
 */
import type { PaperPart } from "../types";

export const MAX_PAPER_PARTS = 6;
export const MAX_PART_NAME = 20;

/** One line as it is typed: the marks stay text while they are written. */
export interface DraftPart {
  name: string;
  marks: string;
  /** Takes a grade only (no marks to add up). */
  grade: boolean;
}

const keyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export const draftPartsOf = (parts: readonly PaperPart[] | undefined): DraftPart[] => (parts ?? []).map((p) => ({ name: p.name, marks: p.max === null ? "" : String(p.max), grade: p.max === null }));

/** What the lines add up to; null when none of them has marks. */
export function totalOfDraft(parts: readonly DraftPart[]): number | null {
  const numbers = parts.filter((p) => !p.grade && p.marks.trim() !== "").map((p) => Number(p.marks));
  return numbers.length === 0 ? null : numbers.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
}

/** The first thing wrong with the lines, or undefined. No lines at all is fine: the paper is one box. */
export function partsProblem(parts: readonly DraftPart[]): string | undefined {
  if (parts.length === 0) return undefined;
  if (parts.length === 1) return "Add a second line, or take the lines off";
  if (parts.some((p) => p.name.trim() === "")) return "Name every line";
  const twice = parts.find((p, i) => parts.findIndex((x) => keyOf(x.name) === keyOf(p.name)) !== i);
  if (twice) return `${twice.name.trim()} is in this paper twice`;
  if (parts.some((p) => !p.grade && (!Number.isInteger(Number(p.marks)) || p.marks.trim() === "" || Number(p.marks) < 1 || Number(p.marks) > 1000))) return "Write the marks of every line (1 to 1000), or tick Grade";
  if ((totalOfDraft(parts) ?? 0) > 1000) return "The lines add up to more than 1000";
  return undefined;
}

/** What is sent: the lines with their marks (null for a grade). */
export const partsBody = (parts: readonly DraftPart[]): PaperPart[] => parts.map((p) => ({ name: p.name.trim().replace(/\s+/g, " "), max: p.grade ? null : Number(p.marks) }));

/** "Written 40 · Oral 10 · Rhymes (grade)": a paper's lines in a few words; empty when it has none. */
export const partsText = (parts: readonly PaperPart[] | undefined): string => (parts ?? []).map((p) => (p.max === null ? `${p.name} (grade)` : `${p.name} ${p.max}`)).join(" · ");
