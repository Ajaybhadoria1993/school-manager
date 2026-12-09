import type { ClassTestRow } from "../types";

export type TestStatus = "coming" | "due" | "in";

export const TEST_STATUS_LABEL: Record<TestStatus, string> = { coming: "Coming", due: "Marks due", in: "Marks in" };

/** The filter of the Class tests tab: every status, or one. */
export const TEST_FILTER_OPTIONS = [{ value: "all", label: "All" }, ...(["coming", "due", "in"] as const).map((v) => ({ value: v, label: TEST_STATUS_LABEL[v] }))];

/** Where a test stands: not held yet, held and the marks not in, or marks in (even some of them). */
export function testStatus(t: Pick<ClassTestRow, "date" | "marked">, today: string): TestStatus {
  return t.date > today ? "coming" : t.marked > 0 ? "in" : "due";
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
