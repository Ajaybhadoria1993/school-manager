import { Undo2 } from "lucide-react";
import type { GridWeek } from "../../types";
import { Button } from "../ui/Button";
import { cn } from "../../utils/helpers";

/** Which days of a month a week starts on: a school week is numbered by the day its Monday falls on (the server's `weekOfDate`). */
export const WEEK_DAYS = ["1st – 7th", "8th – 14th", "15th – 21st", "22nd on"] as const;

/**
 * Week 1 to 4 of a class's timetable (2026-12-06). Week 1 is the class's own timetable; a week that was never changed follows it ("Same as
 * Week 1") until something is saved in it. A week with its own timetable can be given back to Week 1.
 */
export function WeekTabs({
  week,
  weeks,
  onWeek,
  onReset,
  busy,
}: {
  week: number;
  weeks: GridWeek[];
  onWeek: (week: number) => void;
  onReset: () => void;
  busy: boolean;
}) {
  const here = weeks.find((w) => w.week === week);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="week-tabs">
      <div role="tablist" aria-label="Week of the month" className="inline-flex rounded-xl border border-border bg-surface p-1">
        {weeks.map((w) => (
          <button
            key={w.week}
            type="button"
            role="tab"
            aria-selected={w.week === week}
            title={w.own ? `Week ${w.week} has its own timetable` : `Week ${w.week} is the same as Week 1`}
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
            <span className={cn("text-[11px]", w.week === week ? "text-white/80" : "text-foreground-muted")}>{WEEK_DAYS[w.week - 1]}</span>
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
