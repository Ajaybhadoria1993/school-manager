import { clock12 } from "../../utils/clock";
import { BookOpen, Plus, TriangleAlert, UtensilsCrossed } from "lucide-react";
import { cellAt, cellKey, dayEnds, teacherOf, type GridModel } from "../../utils/timetable";
import { cn } from "../../utils/helpers";
import { withoutArrival } from "../../utils/timings";
import type { ClassLeavePeriod, GridCell, GridView } from "../../types";
import { ON_LEAVE_BOX, OnLeaveLesson } from "./OnLeaveLesson";

/** A subject's name in full (2026-11-23: the week is wide enough to show it, user: "subject aur teacher ka naam proper show ho"). */
const fullName = (view: GridView, subjectId: string) => view.allotments.find((x) => x.subjectId === subjectId)?.subjectName ?? "A subject";

/** What a subject is called for a screen reader's name of a period: its code if it has one, else its name. */
const shortName = (view: GridView, subjectId: string) => {
  const a = view.allotments.find((x) => x.subjectId === subjectId);
  return a?.subjectCode ?? a?.subjectName ?? "A subject";
};

/**
 * The holidays and events of a day as small tags (a holiday red, an event blue), at the right of the day's name and date (2026-12-25, the owner:
 * "Christmas niche mat rakho, height badh rahi"), so the heading is no taller. A crowded day shows its first note and counts the rest.
 */
function DayNotes({ notes }: { notes: DayNote[] }) {
  if (notes.length === 0) return null;
  const tag = "block max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-tight";
  const shown = notes.length <= NOTES_FIT ? notes : notes.slice(0, NOTES_FIT - 1);
  const rest = notes.slice(shown.length);
  return (
    <span className="flex min-w-0 flex-col items-end gap-0.5 font-normal">
      {shown.map((n, i) => (
        <span key={i} data-day-note={n.holiday ? "holiday" : "event"} title={n.title} className={cn(tag, n.holiday ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary")}>
          {n.title}
        </span>
      ))}
      {rest.length > 0 && (
        <span data-day-note="more" title={rest.map((n) => n.title).join(", ")} className={cn(tag, "bg-surface text-foreground-muted")}>
          +{rest.length}
        </span>
      )}
    </span>
  );
}

/** What the school calendar says about a day (a holiday or an event): shown beside the day's name and date. */
export interface DayNote {
  title: string;
  holiday: boolean;
}

/** A day's heading has two lines (its name, its date): two notes fit beside them; more are one note and a count ("+2"). */
const NOTES_FIT = 2;

/**
 * The week as a table, in the look of the reference pictures (2026-11-22; 2026-11-23: white period boxes with a book and a down arrow, the lunch a band
 * with its times, the header row shaded): a column for each day the class has school, a row for each period
 * with its name and times at the left; the lunch (striped orange) and a break as a band across the days. A lesson is a card in its subject's
 * colour with a bar at its left, the subject and its teacher; an empty period is a dashed box with a +. A period is a button: clicking it opens
 * the box to pick its subject beside it (the page's job; this only says which period and which button), and the period being worked on has a
 * blue ring. A period that has something wrong has a red edge and says it (the whole of it in its title); one only worth a look has no mark (2026-12-25).
 * The last row says when the class's day ends: the end of its last period that has a lesson.
 */
export function GridTable({
  view,
  dateOf,
  notesOf,
  isPast,
  leaveOf,
  model,
  cells,
  problems,
  openKey,
  onCell,
}: {
  view: GridView;
  /** The date of a day under the heading ("14 Dec"), when the page knows it (the class timetable's week tabs). */
  dateOf?: (day: number) => string;
  /** The calendar's holidays and events on a day, shown under its date (2026-12-25, the owner: "Friday 25 h to Christmas aa jaye"). */
  notesOf?: (day: number) => DayNote[];
  /** A week whose dates are all over: its periods are shut. */
  isPast?: (day: number) => boolean;
  /** The leave of a lesson's teacher on that day's date (2026-12-31): the period says so. */
  leaveOf?: (day: number, period: number, subjectId: string, teacherId: string | null) => ClassLeavePeriod | undefined;
  model: GridModel;
  cells: GridCell[];
  /** Each subject's colour (the boxes are one soft blue since 2026-11-23; kept for the callers). */
  colors?: Map<string, string>;
  /** Each subject's bar colour (`subjectAccents`; not drawn since 2026-11-23, kept for the callers). */
  accents?: Map<string, { bar: string; dot: string }>;
  /** Periods with something wrong, by key, and what. */
  problems: Map<string, string[]>;
  /** The period whose box is open now (`cellKey`), if any. */
  openKey: string | null;
  onCell: (day: number, period: number, button: HTMLButtonElement) => void;
}) {
  // The rows follow the day with the most rows; a day that has fewer periods has nothing in the rest.
  const reference = view.days.reduce((best, d) => (d.slots.length > best.slots.length ? d : best), view.days[0]);
  if (!reference) return null;
  const ends = dayEnds(view);
  // Every day ends at the same time (or none has a lesson yet): one band, the time in the first column (the second reference picture).
  const endTimes = view.days.map((d) => ends.get(d.day) ?? null);
  const sameEnd = endTimes.every((e) => e === endTimes[0]);
  const lastEnd = endTimes[0] ?? null;

  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface p-2 shadow-card">
      <table className="w-full min-w-[44rem] table-fixed border-separate border-spacing-1.5 text-sm" aria-label="Weekly timetable">
        <thead>
          <tr className="text-left text-sm font-bold text-foreground">
            <th scope="col" className="w-32 rounded-l-lg bg-surface-muted/70 px-3 py-2.5">Period</th>
            {view.days.map((d, i) => (
              <th key={d.day} scope="col" className={cn("bg-surface-muted/70 px-3 py-2.5", i === view.days.length - 1 && "rounded-r-lg", isPast?.(d.day) && "text-foreground-muted")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="shrink-0">
                    {d.name}
                    {dateOf && <span className="mt-0.5 block text-xs font-medium text-foreground-muted">{dateOf(d.day)}</span>}
                  </div>
                  {notesOf && <DayNotes notes={notesOf(d.day)} />}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {withoutArrival(reference.slots).map((slot, i) =>
            slot.period === null ? (
              (() => {
                // The lunch is a striped orange band across the week; a short break a grey one.
                const lunch = slot.label.toLowerCase().includes("lunch");
                const band = lunch ? "bg-orange-soft text-orange-hover" : "bg-surface-muted text-foreground-muted";
                const stripes = lunch ? { backgroundImage: "repeating-linear-gradient(135deg, transparent 0 10px, rgb(245 158 11 / 0.1) 10px 20px)" } : undefined;
                return (
                  <tr key={i}>
                    <th scope="row" style={stripes} className={cn("rounded-l-lg px-3 py-2 text-left text-sm font-bold", band)}>
                      <span className="flex items-start gap-2">
                        {lunch && <UtensilsCrossed className="mt-0.5 size-4 shrink-0" aria-hidden />}
                        <span>
                          <span className="block">{lunch ? "Lunch break" : slot.label}</span>
                          <span className="block text-xs font-semibold tabular-nums opacity-80">
                            {clock12(slot.start)}–{clock12(slot.end)}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td colSpan={view.days.length} style={stripes} className={cn("rounded-r-lg px-3 py-2.5 text-center text-sm font-bold", band)}>
                      <span className="inline-flex items-center gap-2">
                        {lunch && <UtensilsCrossed className="size-4" aria-hidden />}
                        <span>{lunch ? "Lunch break" : slot.label}</span>
                        <span className="tabular-nums">
                          {clock12(slot.start)} to {clock12(slot.end)}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })()
            ) : (
              <tr key={i}>
                <th scope="row" className="px-2 py-1 text-left align-middle">
                  <span className="block whitespace-nowrap text-sm font-bold text-foreground">{slot.label}</span>
                  <span className="block whitespace-nowrap text-xs font-normal text-foreground-muted">
                    {clock12(slot.start)} to {clock12(slot.end)}
                  </span>
                </th>
                {view.days.map((d) => {
                  const here = d.slots.find((s) => s.period === slot.period);
                  if (!here) {
                    // A day that is shorter than the others (a Saturday of 5 periods, 2026-12-24: the owner read the old dash as a period that would not
                    // open): it says it has no such period and when it ends. More periods on that day are set in School timings.
                    const last = d.slots.filter((s) => s.period !== null).at(-1);
                    const why = last ? `${d.name} ends at ${clock12(last.end)}, after ${last.label}` : `${d.name} has no periods`;
                    return (
                      <td key={d.day}>
                        <div role="note" aria-label={`${d.name} has no ${slot.label}: ${why}`} title={`${why}. Add periods to this day in School timings.`} className="flex min-h-16 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-muted/50 px-2 text-center text-foreground-muted">
                          <span className="text-xs font-semibold">No period</span>
                          {last && <span className="text-[11px]">Ends {clock12(last.end)}</span>}
                        </div>
                      </td>
                    );
                  }
                  const cell = cellAt(cells, d.day, slot.period!);
                  const key = cellKey(d.day, slot.period!);
                  const wrong = problems.get(key);
                  const leaves = cell?.lessons.map((l) => leaveOf?.(d.day, slot.period!, l.subjectId, teacherOf(model, l))) ?? [];
                  const onLeave = leaves.find(Boolean);
                  const where = `${d.name}, ${here.label}, ${clock12(here.start)} to ${clock12(here.end)}`;
                  return (
                    <td key={d.day} className="align-top">
                      <button
                        type="button"
                        onClick={(e) => onCell(d.day, slot.period!, e.currentTarget)}
                        disabled={isPast?.(d.day)}
                        aria-haspopup="dialog"
                        aria-expanded={openKey === key}
                        aria-label={cell ? `${where}: ${cell.lessons.map((l) => shortName(view, l.subjectId)).join(" and ")}${onLeave ? `, ${onLeave.name} is on leave${onLeave.substitute ? `, ${onLeave.substitute} takes it` : ""}` : ""}` : `${where}: empty`}
                        title={wrong?.join("\n") ?? (isPast?.(d.day) ? "This week is over" : undefined)}
                        className={cn(
                          "group relative flex min-h-16 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-center transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25",
                          cell ? "border-primary/10 bg-primary-soft/45 text-foreground hover:border-primary/40" : "border-border bg-surface hover:border-primary/60 hover:bg-primary-soft/40",
                          onLeave && cn(ON_LEAVE_BOX, "hover:border-warning"),
                          wrong && "border-danger bg-danger-soft/70 ring-2 ring-danger/60",
                          openKey === key && "border-primary ring-2 ring-primary/50",
                          "disabled:pointer-events-none disabled:opacity-45 disabled:grayscale print:disabled:opacity-100 print:disabled:grayscale-0"
                        )}
                      >
                        {cell ? (
                          <>
                            {cell.lessons.map((l, n) => {
                              const teacher = teacherOf(model, l);
                              const leave = leaves[n];
                              if (leave) return <OnLeaveLesson key={l.subjectId} leave={leave} subject={fullName(view, l.subjectId)} />;
                              return (
                                <span key={l.subjectId} className="block w-full min-w-0 leading-tight">
                                  <span className="flex min-w-0 items-center justify-center gap-1.5">
                                    <BookOpen aria-hidden className="size-3.5 shrink-0 text-primary" />
                                    <span className="truncate text-[13px] font-bold" title={fullName(view, l.subjectId)}>
                                      {fullName(view, l.subjectId)}
                                    </span>
                                  </span>
                                  <span className="block truncate text-xs font-medium text-foreground-muted">
                                    {teacher ? (model.teachers.get(teacher)?.name ?? "") : "no teacher"}
                                    {l.room ? ` · ${l.room}` : ""}
                                  </span>
                                </span>
                              );
                            })}
                          </>
                        ) : (
                          <span aria-hidden className="m-auto flex items-center gap-1 text-sm font-medium text-foreground-muted/70 transition-colors group-hover:text-primary group-focus-visible:text-primary">
                            <span className="group-hover:hidden group-focus-visible:hidden">–</span>
                            <Plus className="hidden size-4 group-hover:inline group-focus-visible:inline" />
                            <span className="hidden group-hover:inline group-focus-visible:inline">Add subject</span>
                          </span>
                        )}
                        {/* A small "Clash" tag in the corner, the reason in the title and in the box over the week (2026-12-25, the owner: the long
                            message ran over the next periods and the week looked all wrong). */}
                        {wrong && (
                          <span data-clash className="absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-md bg-danger px-1 py-0.5 text-[10px] font-bold leading-none text-white">
                            <TriangleAlert className="size-2.5 shrink-0" aria-hidden />
                            Clash
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            )
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="rounded-l-lg bg-surface-muted/70 px-3 py-2.5 text-left text-[13.5px] font-semibold text-foreground">
              Class ends
              {sameEnd && lastEnd && <span className="block text-xs font-semibold tabular-nums text-foreground-muted">{clock12(lastEnd)}</span>}
            </th>
            {sameEnd ? (
              <td colSpan={view.days.length} className="rounded-r-lg bg-primary-soft/60 px-3 py-2.5 text-center text-sm font-bold text-primary-deep">
                School day ends
              </td>
            ) : (
              view.days.map((d, i) => (
                <td key={d.day} className={cn("bg-primary-soft/60 px-3 py-2.5 text-sm font-semibold tabular-nums text-primary-deep", i === view.days.length - 1 && "rounded-r-lg")}>
                  {ends.get(d.day) ? clock12(ends.get(d.day)!) : <span className="font-normal text-foreground-muted">–</span>}
                </td>
              ))
            )}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
