import { CalendarDays } from "lucide-react";
import { workingDaysText } from "../../utils/dashboardRange";

/** How many of the days picked the school runs ("19 working days"): beside the date box of every attendance page. */
export function WorkingDaysPill({ days }: { days: number }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-semibold text-foreground-muted shadow-card">
      <CalendarDays className="size-4 shrink-0" aria-hidden />
      {workingDaysText(days)}
    </p>
  );
}
