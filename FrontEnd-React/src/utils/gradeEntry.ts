import type { MarksSheet } from "../types";

export type Way = "marks" | "grades";

/**
 * How a sheet's boxes are filled: as the school says, or, where the teacher picks, what they chose; unchosen, grades when some are already in.
 * An older server says nothing: numbers.
 */
export function wayOf(sheet: MarksSheet | undefined, picked: Way | undefined): { way: Way; picks: boolean; grades: string[] } {
  const give = sheet?.give ?? "marks";
  const grades = (sheet?.scale ?? []).map((g) => g.name);
  if (give !== "either") return { way: give, picks: false, grades };
  const graded = !!sheet?.students.some((s) => s.grade || s.parts?.some((p) => p.marks !== null && p.grade));
  return { way: picked ?? (graded ? "grades" : "marks"), picks: true, grades };
}

export const WAYS = [
  { value: "marks", label: "Marks" },
  { value: "grades", label: "Grades" },
];
