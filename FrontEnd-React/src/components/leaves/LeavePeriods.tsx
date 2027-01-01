import { useGetLeavePeriodsQuery } from "../../redux/api/attendanceApi";
import { longDay } from "../../utils/calendar";
import { clock12 } from "../../utils/clock";
import type { LeavePeriodDay } from "../../types";
import { Skeleton } from "../ui/Skeleton";

const countOf = (day: LeavePeriodDay) => (day.holiday ? `Holiday: ${day.holiday}` : day.periods.length === 0 ? "No periods" : day.periods.length === 1 ? "1 period" : `${day.periods.length} periods`);

/** The periods a teacher has on the days of the leave being answered, day by day (docs/attendance.md > Leave). Read when the window opens. */
export function LeavePeriods({ leaveId }: { leaveId: string }) {
  const { currentData, isError, refetch } = useGetLeavePeriodsQuery(leaveId, { refetchOnMountOrArgChange: true });
  const found = currentData?.data;

  if (isError && !found) {
    return (
      <p className="text-sm text-danger">
        Could not load the periods.{" "}
        <button type="button" onClick={() => void refetch()} className="cursor-pointer font-bold underline">
          Try again
        </button>
      </p>
    );
  }
  if (!found) return <Skeleton className="h-20 rounded-lg" />;
  if (found.days.length === 0) return null;
  return (
    <section aria-label="Periods on these days" className="space-y-1.5">
      <h3 className="text-sm font-bold text-foreground">Periods on {found.days.length + found.moreDays === 1 ? "this day" : "these days"}</h3>
      <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
        {found.days.map((day) => (
          <div key={day.date} className="border-border not-first:border-t">
            <p className="flex items-center justify-between gap-3 bg-background px-3 py-1.5 text-xs font-bold text-foreground">
              <span>{longDay(day.date)}</span>
              <span className="text-foreground-muted">{countOf(day)}</span>
            </p>
            {day.periods.length > 0 && (
              <ul className="divide-y divide-border">
                {day.periods.map((p) => (
                  <li key={`${p.side}-${p.label}-${p.period}-${p.subjectName}`} className="flex items-center gap-3 px-3 py-1.5 text-sm text-foreground">
                    <span className="w-7 shrink-0 font-bold text-primary">P{p.period}</span>
                    <span className="min-w-0 flex-1 break-words">
                      <span className="font-semibold">{p.label}</span> · {p.subjectName}
                      {p.side && <span className="text-foreground-muted"> · {p.side}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-foreground-muted">{clock12(p.start)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {found.moreDays > 0 && <p className="border-t border-border px-3 py-1.5 text-xs font-semibold text-foreground-muted">and {found.moreDays === 1 ? "1 more day" : `${found.moreDays} more days`}</p>}
      </div>
    </section>
  );
}
