import type { ClassTestRow } from "../types";

export type TestStatus = "coming" | "due" | "in";

export const TEST_STATUS_LABEL: Record<TestStatus, string> = { coming: "Coming", due: "Marks due", in: "Marks in" };

/** The filter of the Class tests tab: every status, or one. */
export const TEST_FILTER_OPTIONS = [{ value: "all", label: "All" }, ...(["coming", "due", "in"] as const).map((v) => ({ value: v, label: TEST_STATUS_LABEL[v] }))];

/** Whether any marks are written for the test (also a child's who has left the class since). */
export const hasMarks = (t: Pick<ClassTestRow, "marked" | "hasMarks">): boolean => t.hasMarks ?? t.marked > 0;

/** Under the marks of a test that has some: how many changes are left, or that they are final (2026-12-18). Nothing from an older server. */
export function editsText(t: { editsLeft?: number; locked?: boolean }): string | null {
  if (t.locked) return "The marks are final";
  if (t.editsLeft === undefined) return null;
  return `${t.editsLeft} ${t.editsLeft === 1 ? "change" : "changes"} left`;
}

/** The line shown when Save would change marks that are already in, with what is left after it. */
export function changeWarning(editsLeft: number | undefined): string {
  const first = "This changes marks that are already in.";
  if (editsLeft === undefined) return first;
  const after = editsLeft - 1;
  return after <= 0 ? `${first} After this the marks are final.` : `${first} After this, ${after} more ${after === 1 ? "change" : "changes"}.`;
}

/** Where a test stands: not held yet, held and the marks not in, or marks in (even some of them). */
export function testStatus(t: Pick<ClassTestRow, "date" | "marked" | "hasMarks">, today: string): TestStatus {
  return t.date > today ? "coming" : hasMarks(t) ? "in" : "due";
}

/** The tests of one class (a class key `classId:sectionId`, or all) and one status (or all), in the order they came in. */
export function filterTests(tests: ClassTestRow[], today: string, classKey: string, status: string): ClassTestRow[] {
  return tests.filter((t) => (classKey === "all" || `${t.classId}:${t.sectionId ?? "none"}` === classKey) && (status === "all" || testStatus(t, today) === status));
}

/** The classes that have a test, once each, in the order of the list. */
export function classesOfTests(tests: ClassTestRow[]): { value: string; label: string }[] {
  const seen = new Map<string, string>();
  for (const t of tests) seen.set(`${t.classId}:${t.sectionId ?? "none"}`, t.label);
  return [...seen].map(([value, label]) => ({ value, label }));
}
