import { useAppSelector } from "../../redux/hooks";

/** The table of a date sheet: every cell boxed and short, like a printed one. */
export const sheetTable =
  "w-full border-collapse text-left text-sm text-foreground [&_td]:border [&_td]:px-3 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:bg-surface-muted/60 [&_th]:px-3 [&_th]:py-1.5 [&_th]:font-bold";

/**
 * An exam's time table as a school prints its date sheet (2026-12-04, the user, with a board's "Examination Schedule" as the reference: "waisa hi
 * rakho"): the school, the exam, the heading, whom it is for and the one time on top, the table (given by the page) and the instructions under it.
 */
export function DateSheet({
  title,
  forText,
  time,
  notes,
  children,
}: {
  /** The exam and its days. */
  title: string;
  /** The class, or "All classes". */
  forText: string;
  /** "Time: 9:00 AM to 12:00 PM · Come by 8:30 AM" when every paper has one time; else the table says each. */
  time: string | null;
  notes: string[];
  children: React.ReactNode;
}) {
  const school = useAppSelector((state) => state.auth.tenant?.name);
  return (
    // The whole width of the page (2026-12-04, the user: "iski width full rakho").
    <section aria-label={`Date sheet: ${forText}`} className="w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      <header className="space-y-1 px-4 pt-4 text-center">
        {school && <p className="text-lg font-bold text-foreground">{school}</p>}
        <p className="text-sm font-semibold text-foreground-muted">{title}</p>
        <p className="mx-auto w-fit rounded-md bg-foreground px-4 py-1 text-sm font-bold text-surface">Examination Schedule</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-bold text-foreground">
        <p>{forText}</p>
        {time && <p>{time}</p>}
      </div>
      <div className="overflow-x-auto px-4 pb-4">{children}</div>
      {notes.length > 0 && (
        <div className="border-t border-border px-4 py-3 text-sm text-foreground">
          <p className="font-bold">Instructions</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
