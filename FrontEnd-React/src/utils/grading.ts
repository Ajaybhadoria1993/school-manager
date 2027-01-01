/** The school's grades as they are typed in Grading system: where each starts; where it ends is worked out from the one above. */
import type { GradeBand } from "../types";
import { MAX_GRADE_LETTERS } from "../constants/grading";

export interface GradeRow {
  key: number;
  /** "" while it is not written. The last row always starts at 0. */
  min: string;
  grade: string;
}

/** Always capital letters, three at most: "a++" is A++. */
export const gradeText = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9+-]/g, "").slice(0, MAX_GRADE_LETTERS);

export const rowsOf = (bands: readonly GradeBand[]): GradeRow[] => [...bands].sort((a, b) => b.min - a.min).map((b, key) => ({ key, min: String(b.min), grade: b.grade }));

/** Where a row ends: one below the row above it that says where it starts; the best ends at 100. */
export function endOf(rows: readonly GradeRow[], at: number): number {
  const above = rows.slice(0, at).filter((r) => r.min !== "").at(-1);
  return above ? Number(above.min) - 1 : 100;
}

/** Highest first; the ones not written yet stay just above the last, which starts at 0. */
export function inOrder(rows: readonly GradeRow[]): GradeRow[] {
  const last = rows.at(-1);
  if (!last) return [];
  const upper = rows.slice(0, -1);
  return [...upper.filter((r) => r.min !== "").sort((a, b) => Number(b.min) - Number(a.min)), ...upper.filter((r) => r.min === ""), { ...last, min: "0" }];
}

/** What is wrong with where a row starts, or undefined. */
export function startProblem(rows: readonly GradeRow[], at: number): string | undefined {
  const row = rows[at];
  const last = at === rows.length - 1;
  if (!last && row.min === "") return "Write where it starts";
  if (!last && !(Number(row.min) >= 1 && Number(row.min) <= 100)) return "1 to 100";
  if (rows.some((r, i) => i < at && r.min !== "" && Number(r.min) === Number(row.min))) return "Two grades start here";
  return undefined;
}

/** What is wrong with a row's grade, or undefined. */
export function gradeProblem(rows: readonly GradeRow[], at: number): string | undefined {
  const row = rows[at];
  if (row.grade === "") return "Write the grade";
  if (!/^[A-Z]/i.test(row.grade)) return "Start with a letter";
  // A grade saved before the rule.
  if (gradeText(row.grade) !== row.grade) return "Up to 3 capital letters";
  if (rows.some((r, i) => i < at && r.grade === row.grade)) return `${row.grade} is there twice`;
  return undefined;
}

export const bandsOf = (rows: readonly GradeRow[]): GradeBand[] => rows.map((r) => ({ min: Number(r.min), grade: r.grade }));
