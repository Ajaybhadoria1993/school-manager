import { Link } from "react-router";
import { CalendarDays, ChevronRight, Inbox } from "lucide-react";
import { useGetCalendarQuery, useGetLeavesQuery } from "../../../redux/api/classroomApi";
import { addDays, dayRange } from "../../../utils/calendar";
import { specialEntries, specialSummary } from "../../../utils/specialDay";
import { Badge } from "../../ui/Badge";
import { DashCard } from "../school/DashCard";
import { SpecialDayLine } from "../SpecialDayLine";

/** How far ahead of the day the calendar is read, and how many of its entries are said. */
const AHEAD = 30;
const SHOWN = 3;

/** The calendar from the day shown on: one request, read by both the line of the day and Coming up. */
const useAhead = (date: string) => useGetCalendarQuery({ from: date, to: addDays(date, AHEAD) }).currentData?.data;

/** The special days the day shown is one of, each in a line on top; nothing on an ordinary day. */
export function SpecialDayToday({ date, today }: { date: string; today: boolean }) {
  const days = (useAhead(date)?.special ?? []).filter((d) => d.date <= date && d.endDate >= date);
  return days.map((d) => <SpecialDayLine key={d.id} today={today} title={d.title} detail={`${d.classIds.length === 0 ? "Whole school" : d.classNames.join(", ")} · ${specialSummary(d)}`} />);
}

/** The next holidays, events and special days from the day shown; nothing when the calendar has none. */
export function ComingUp({ date }: { date: string }) {
  const data = useAhead(date);
  const next = [...(data?.items ?? []), ...specialEntries(data?.special ?? [])]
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
            {e.kind === "special" && <Badge tone="warning">Special day</Badge>}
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
