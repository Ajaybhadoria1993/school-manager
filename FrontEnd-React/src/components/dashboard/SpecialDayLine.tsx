import { Link } from "react-router";
import { ChevronRight, Star } from "lucide-react";

/** A special day of the day the dashboard shows, in one line on top; it opens the calendar. */
export function SpecialDayLine({ today, title, detail }: { today: boolean; title: string; detail?: string }) {
  return (
    <Link to="/calendar" className="flex items-center gap-3 rounded-2xl border border-warning-line bg-warning-soft px-4 py-3 text-sm text-foreground shadow-card hover:border-warning!">
      <Star className="size-5 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="font-bold">
          {today ? "Today: " : ""}
          {title}
        </span>
        {detail && <span className="text-foreground-muted"> · {detail}</span>}
      </span>
      <ChevronRight className="size-4 shrink-0 text-foreground-muted" aria-hidden />
    </Link>
  );
}
