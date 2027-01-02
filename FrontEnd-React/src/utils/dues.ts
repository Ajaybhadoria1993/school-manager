import type { FeeClassTotals } from "../types";

/** The last line of the classes' fees: every class added up (in paise, so that no rupee is lost to rounding). */
export function duesTotal(classes: readonly FeeClassTotals[]): Omit<FeeClassTotals, "id" | "name"> {
  const sum = (of: (c: FeeClassTotals) => number) => classes.reduce((t, c) => t + Math.round(of(c) * 100), 0) / 100;
  return { students: classes.reduce((t, c) => t + c.students, 0), total: sum((c) => c.total), paid: sum((c) => c.paid), due: sum((c) => c.due), dueNow: sum((c) => c.dueNow) };
}
