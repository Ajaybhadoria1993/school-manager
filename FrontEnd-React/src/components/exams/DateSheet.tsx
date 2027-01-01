import { useAppSelector } from "../../redux/hooks";

/** The table of a date sheet: every cell boxed and short, like a printed one. */
export const sheetTable =
  "w-full border-collapse text-left text-sm text-foreground [&_td]:border [&_td]:px-3 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:bg-surface-muted/60 [&_th]:px-3 [&_th]:py-1.5 [&_th]:font-bold";

/**
 * The table of the Exam timetable page, in the look of the owner's Exam Management reference (2026-12-09): no ruled boxes, a tinted heading row and
 * a light line between the rows; the page wraps it in a rounded border.
 */
export const scheduleTable =
  "w-full border-separate border-spacing-0 text-left text-sm text-foreground [&_th]:bg-primary-soft/50 [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-semibold [&_td]:border-t [&_td]:border-border/70 [&_td]:px-3 [&_td]:py-3 [&_td]:align-middle";

/**
 * An exam's time table as a school prints its date sheet (2026-12-04, the user, with a board's "Examination Schedule" as the reference: "waisa hi
 * rakho"): the school, the exam, the heading, whom it is for and the one time on top, the table (given by the page) and the instructions under it.
 */
export function DateSheet({
  title,
  forText,
  time,
  notes,
  notesAction,
  notesEditor,
  footer,
  plain = false,
  top,
  children,
}: {
  /** The exam and its days. */
  title: string;
  /** The class, or "All classes". */
  forText: string;
  /** "Time: 9:00 AM to 12:00 PM · Come by 8:30 AM" when every paper has one time; else the table says each. */
  time: string | null;
  notes: string[];
  /** At the right of the heading of the instructions (a pencil that changes them in place). */
  notesAction?: React.ReactNode;
  /** Written in the place of the instructions while they are being changed. */
  notesEditor?: React.ReactNode;
  /** The bottom of the sheet (the page's Save and Cancel). */
  footer?: React.ReactNode;
  /** Without the printed heading (the school, the exam, "Examination Schedule"): the class and the time, then the table (the Exam timetable page, 2026-12-09). */
  plain?: boolean;
  /** In the place of the class and the time (the Exam timetable page: the time with its button, and Preview). */
  top?: React.ReactNode;
  children: React.ReactNode;
}) {
  const school = useAppSelector((state) => state.auth.tenant?.name);
  return (
    // The whole width of the page (2026-12-04, the user: "iski width full rakho").
    <section aria-label={`Date sheet: ${forText}`} className="w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
      {!plain && (
      <header className="space-y-1 px-4 pt-4 text-center">
        {school && <p className="text-lg font-bold text-foreground">{school}</p>}
        <p className="text-sm font-semibold text-foreground-muted">{title}</p>
        <p className="mx-auto w-fit rounded-md bg-foreground px-4 py-1 text-sm font-bold text-surface">Examination Schedule</p>
      </header>
      )}
      <div className={`flex flex-wrap items-center justify-between gap-2 px-4 text-sm font-bold text-foreground ${plain ? "pb-3 pt-4" : "py-3"}`}>
        {top ?? (
          <>
            <p>{forText}</p>
            {time && <p>{time}</p>}
          </>
        )}
      </div>
      <div className="overflow-x-auto px-4 pb-4">{children}</div>
      {(notes.length > 0 || notesAction || notesEditor) && (
        <div className="border-t border-border px-4 py-3 text-sm text-foreground">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">Instructions</p>
            {!notesEditor && notesAction}
          </div>
          {notesEditor ?? (
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {notes.length === 0 ? <li className="list-none text-foreground-muted">No instructions yet</li> : notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          )}
        </div>
      )}
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface-muted/40 px-4 py-3">{footer}</div>}
    </section>
  );
}
