import { ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import type { GridWeek } from "../../types";
import { Button } from "../ui/Button";
import { monthLabel } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { shiftMonth, weekDatesLabel } from "../../utils/timetable";

const WEEK_RULE = ["its Monday is on the 1st to 7th", "its Monday is on the 8th to 14th", "its Monday is on the 15th to 21st", "its Monday is on the 22nd or later"];

/**
 * Week 1 to 4 of a class's timetable (2026-12-06). Week 1 is the class's own timetable; a week that was never changed follows it ("Same as
 * Week 1") until something is saved in it. A week with its own timetable can be given back to Week 1.
 */
export function WeekTabs({
  week,
  weeks,
  shown,
  onShown,
  onWeek,
  onReset,
  busy,
}: {
  week: number;
  weeks: GridWeek[];
  /** A day of the month on show ("2026-12-09") and the way to change it. */
  shown: string;
  onShown: (date: string) => void;
  onWeek: (week: number) => void;
  onReset: () => void;
  busy: boolean;
}) {
  const here = weeks.find((w) => w.week === week);
  // The real dates of this month: a school week is numbered by the day its Monday falls on, which "8th – 14th" read as the day itself.
  // Only the dates change with the arrows; Week 1 to 4 are the same timetables every month.
  const today = shown;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="week-tabs">
      <div className="inline-flex items-center gap-0.5 rounded-xl border border-border bg-surface p-1">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => onShown(shiftMonth(shown, -1))}
          className="grid size-8 cursor-pointer place-items-center rounded-lg text-foreground-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <span data-testid="week-month" className="min-w-28 text-center text-sm font-semibold text-foreground">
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
      <div role="tablist" aria-label="Week of the month" className="inline-flex rounded-xl border border-border bg-surface p-1">
        {weeks.map((w) => (
          <button
            key={w.week}
            type="button"
            role="tab"
            aria-selected={w.week === week}
            title={`Week ${w.week}: a week of the month is Week ${w.week} when ${WEEK_RULE[w.week - 1]}. ${w.own ? `It has its own timetable.` : `It is the same as Week 1.`}`}
            onClick={() => onWeek(w.week)}
            className={cn(
              "flex cursor-pointer flex-col items-start rounded-lg px-3 py-1 text-left leading-tight transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
              w.week === week ? "bg-primary text-white" : "text-foreground-muted hover:text-foreground"
            )}
          >
            <span className="flex items-center gap-1 text-sm font-semibold">
              Week {w.week}
              {w.week > 1 && w.own && <span aria-hidden className={cn("size-1.5 rounded-full", w.week === week ? "bg-white" : "bg-primary")} />}
            </span>
            <span className={cn("text-[11px]", w.week === week ? "text-white/80" : "text-foreground-muted")}>{weekDatesLabel(w.week, today)}</span>
          </button>
        ))}
      </div>
      {week > 1 && here?.own && (
        <Button variant="outline" onClick={onReset} disabled={busy} title="Take this week's own timetable away; it follows Week 1 again">
          <Undo2 className="size-4" aria-hidden />
          Same as Week 1
        </Button>
      )}
    </div>
  );
}
