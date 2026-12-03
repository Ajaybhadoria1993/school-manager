import { z } from "zod";

/**
 * A list of children (attendance, marks) names each child once. The same child twice would mean two answers for one question, and the
 * server quietly keeping the last one (a teacher who typed 45 and 54 would find 54 on the report card). `superRefine` it: the second
 * row gets the message, at `<list>.<row>.studentId`.
 */
export function listedOnce<T extends { studentId: string }>(rows: T[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    if (seen.has(row.studentId)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i, "studentId"], message: "A child is listed twice" });
    seen.add(row.studentId);
  });
}
