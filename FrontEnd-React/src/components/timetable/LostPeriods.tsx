import type { LostPeriods } from "../../types";

/**
 * Filled periods a timing change would lose (2026-12-25, owner): said in periods, never "lessons" (a lesson is a chapter of a subject in this
 * school), with the list the server sends, the same in every window that asks before taking them out (School timings, a department's, a
 * class's own timing, "Use the school's timing").
 */

/** The periods the server listed (`details` of SCHEDULE_IN_USE or LESSONS_IN_REMOVED_PERIODS), or null when it listed none. */
export function lostPeriodsOf(details: unknown): LostPeriods | null {
  if (!Array.isArray(details)) return null;
  const items = (details as { path?: string; message?: string; periods?: number; unit?: string }[]).filter((d) => d.path === "lessons" && d.message);
  if (items.length === 0) return null;
  const units = [...new Set(items.map((d) => d.unit ?? d.message!.split(":")[0]))];
  return { lines: items.map((d) => d.message!), count: items.reduce((n, d) => n + (d.periods ?? 0), 0), units };
}

/** "this period" / "these 3 periods" (how many the server listed; "those periods" when it gave no list). */
export function periodsWord(lost: LostPeriods | null): string {
  if (!lost) return "those periods";
  return lost.count === 1 ? "this period" : `these ${lost.count} periods`;
}

/** The button that takes them out: "Take these 3 periods out and save" (`then`: what it does after, "use the school's timing"). */
export const takeOutLabel = (lost: LostPeriods | null, then = "save") => `Take ${periodsWord(lost)} out and ${then}`;

/**
 * The note in the window: the server's sentence, the periods one by one, and that they go for good. `before` is said first ("Pre-Primary's
 * timing is saved.").
 */
export function LostPeriodsNote({ message, details, before }: { message: string | undefined; details: unknown; before?: string }) {
  const lost = lostPeriodsOf(details);
  const what = periodsWord(lost);
  return (
    <div role="alert" className="space-y-2 rounded-xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning">
      <p className="font-semibold">{message}</p>
      {lost && (
        <ul aria-label="Periods that would be lost" className="list-disc space-y-0.5 pl-5">
          {lost.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <p>
        {before ? `${before} ` : ""}If you go on, {what} {lost?.count === 1 ? "is" : "are"} taken out of the timetable. This cannot be undone.
      </p>
    </div>
  );
}
