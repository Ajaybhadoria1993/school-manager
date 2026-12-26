import { lostPeriodsOf, periodsWord } from "../../utils/lostPeriods";

/**
 * Filled periods a timing change would lose (2026-12-25, owner): said in periods, never "lessons" (a lesson is a chapter of a subject in this
 * school), with the list the server sends, the same in every window that asks before taking them out (School timings, a department's, a
 * class's own timing, "Use the school's timing").
 */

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
