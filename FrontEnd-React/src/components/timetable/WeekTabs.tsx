import { ChevronLeft, ChevronRight } from "lucide-react";
import type { GridWeek } from "../../types";
import { monthLabel } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { shiftMonth, weekDatesLabel } from "../../utils/timetable";

const WEEK_RULE = ["its Monday is on the 1st to 7th", "its Monday is on the 8th to 14th", "its Monday is on the 15th to 21st", "its Monday is on the 22nd or later"];

/** The month whose dates the week tabs and the day headings show, with arrows to the one before and after (in the class's line of tools). */
export function MonthArrows({ shown, onShown }: { shown: string; onShown: (date: string) => void }) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-xl border border-border bg-surface p-1 @6xl:shrink-0">
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => onShown(shiftMonth(shown, -1))}
        className="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <span data-testid="week-month" className="min-w-24 whitespace-nowrap text-center text-sm font-semibold text-foreground">
        {monthLabel(shown.slice(0, 7))}
      </span>
      <button
        type="button"
        aria-label="Next month"
        onClick={() => onShown(shiftMonth(shown, 1))}
        className="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
      >
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * Week 1 to 4 of a class's timetable (2026-12-06). Week 1 is the class's own timetable; a week that was never changed follows it until something
 * is saved in it. The way to give a week back to Week 1 ("Same as Week 1") is under the week, beside Save (2026-12-25), not here.
 * 2026-12-25, the owner: "niche rakho aur poori width do, tab jaisa, 2 line me": a row of four tabs across the whole width above the week, each
 * with its name over its dates. The month's arrows stay in the line of tools (`MonthArrows`).
 */
export function WeekTabs({
  week,
  weeks,
  shown,
  onWeek,
}: {
  week: number;
  weeks: GridWeek[];
  /** A day of the month on show ("2026-12-09"): the tabs say that month's dates. */
  shown: string;
  onWeek: (week: number) => void;
}) {
  // The real dates of this month: a school week is numbered by the day its Monday falls on. Only the dates change with the month's arrows;
  // Week 1 to 4 are the same timetables every month.
  return (
    <div data-testid="week-tabs" className="print:hidden">
      <div role="tablist" aria-label="Week of the month" className="grid w-full grid-cols-4 gap-1 rounded-xl border border-border bg-surface p-1">
        {weeks.map((w) => (
          <button
            key={w.week}
            type="button"
            role="tab"
            aria-selected={w.week === week}
            title={`Week ${w.week}: a week of the month is Week ${w.week} when ${WEEK_RULE[w.week - 1]}. ${w.own ? `It has its own timetable.` : `It is the same as Week 1.`}`}
            onClick={() => onWeek(w.week)}
            className={cn(
              "flex min-w-0 cursor-pointer flex-col items-center rounded-lg px-2 py-1.5 text-center leading-tight transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              w.week === week ? "bg-primary text-white" : "text-foreground-muted hover:bg-surface-muted hover:text-foreground"
            )}
          >
            <span className="flex items-center gap-1 text-sm font-semibold">
              Week {w.week}
              {w.week > 1 && w.own && <span aria-hidden className={cn("size-1.5 rounded-full", w.week === week ? "bg-white" : "bg-primary")} />}
            </span>
            <span className={cn("max-w-full truncate text-xs", w.week === week ? "text-white/80" : "text-foreground-muted")}>{weekDatesLabel(w.week, shown)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
