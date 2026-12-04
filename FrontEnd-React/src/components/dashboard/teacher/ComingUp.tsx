import { Link } from "react-router";
import { CalendarDays, ChevronRight, Inbox } from "lucide-react";
import { useGetCalendarQuery, useGetLeavesQuery } from "../../../redux/api/classroomApi";
import { addDays, dayRange } from "../../../utils/calendar";
import { Badge } from "../../ui/Badge";
import { DashCard } from "../school/DashCard";

/** How far ahead of the day the calendar is read, and how many of its entries are said. */
const AHEAD = 30;
const SHOWN = 3;

/** The next holidays and events from the day shown; nothing when the calendar has none. */
export function ComingUp({ date }: { date: string }) {
  const items = useGetCalendarQuery({ from: date, to: addDays(date, AHEAD) }).currentData?.data.items ?? [];
  const next = items
    .filter((e) => e.endDate >= date)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, SHOWN);
  if (next.length === 0) return null;
  return (
    <DashCard
      title="Coming up"
      icon={<CalendarDays className="size-4" />}
      aside={
        <Link to="/calendar" className="text-primary hover:text-primary-deep">
          Calendar →
        </Link>
      }
    >
      <ul className="space-y-2">
        {next.map((e) => (
          <li key={e.id} className="flex items-center gap-3 text-sm">
            <span className="w-20 shrink-0 text-xs font-bold text-foreground-muted">{dayRange(e.startDate, e.endDate)}</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-foreground">{e.title}</span>
            {e.kind === "holiday" && <Badge tone="warning">Holiday</Badge>}
          </li>
        ))}
      </ul>
    </DashCard>
  );
}

/** The leave requests of their class's children waiting for an answer: one line that opens them; nothing when none waits. */
export function LeavesWaiting() {
  const items = useGetLeavesQuery("pending", { refetchOnMountOrArgChange: true }).data?.data.items ?? [];
  const waiting = items.filter((l) => l.canDecide !== false).length;
  if (waiting === 0) return null;
  return (
    <Link to="/leaves" className="flex items-center gap-3 rounded-2xl border border-warning-line bg-warning-soft px-4 py-3 text-sm font-semibold text-foreground shadow-card hover:border-warning!">
      <Inbox className="size-5 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1">{waiting === 1 ? "1 student leave request is waiting for your answer" : `${waiting} student leave requests are waiting for your answer`}</span>
      <ChevronRight className="size-4 shrink-0 text-foreground-muted" aria-hidden />
    </Link>
  );
}
