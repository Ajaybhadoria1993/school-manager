import type { TimingClash } from "../types";

/** The clashes a refused timing save lists (`details[].clash`); none for any other refusal. */
export function timingClashes(error: { code?: string; details?: unknown } | null | undefined): TimingClash[] {
  if (error?.code !== "TIMETABLE_CLASHES" || !Array.isArray(error.details)) return [];
  return (error.details as { clash?: TimingClash }[]).flatMap((d) => (d.clash ? [d.clash] : []));
}

/** How many clashes there are in all: the list holds no more than the server says at once. */
export function timingClashTotal(error: { code?: string; details?: unknown } | null | undefined): number {
  const listed = timingClashes(error).length;
  if (listed === 0) return 0;
  return Math.max(listed, (error!.details as { total?: number }[])[0]?.total ?? listed);
}
