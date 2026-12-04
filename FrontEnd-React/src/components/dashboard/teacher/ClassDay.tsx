import { Link } from "react-router";
import { Users } from "lucide-react";
import { useClassDay } from "../../../hooks/useClassDay";
import type { AttendanceStatus, MyClass } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { weekdayDay } from "../../../utils/exams";
import { cn } from "../../../utils/helpers";
import { noNumbers, unitKeyOf } from "../../../utils/teacherDay";
import { Skeleton } from "../../ui/Skeleton";
import { DashCard } from "../school/DashCard";

const COUNTS: { status: AttendanceStatus; label: string; tone: string }[] = [
  { status: "present", label: "Present", tone: "bg-success-soft text-success" },
  { status: "late", label: "Late", tone: "bg-warning-soft text-warning" },
  { status: "absent", label: "Absent", tone: "bg-danger-soft text-danger" },
  { status: "leave", label: "Leave", tone: "bg-info-soft text-info" },
];
/** How many absent children are named before "+ more". */
const NAMED = 6;

/** A class the teacher holds, on the day: how many came, who is absent, and the way to its attendance. */
export function ClassDay({ item, date, today }: { item: MyClass; date: string; today: string }) {
  const res = useClassDay(item, date, today);
  const day = res.currentData?.data;
  const isToday = date === today;
  const canTake = !item.attendance || !!item.coversToday;
  const instead = day ? noNumbers(day) : null;
  const absent = day?.students.filter((s) => s.status === "absent") ?? [];

  return (
    <DashCard
      title={isToday ? `${item.label} today` : `${item.label} on ${weekdayDay(date)}`}
      icon={<Users className="size-4" />}
      aside={
        isToday && day && (
          <Link to={`/class-attendance?class=${unitKeyOf(item)}`} className={cn("font-bold", instead === "Not taken" && canTake ? "rounded-lg bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary-deep" : "text-primary hover:text-primary-deep")}>
            {instead === "Not taken" && canTake ? "Take attendance" : "Open →"}
          </Link>
        )
      }
    >
      {date > today ? (
        <p className="text-sm text-foreground-muted">Attendance is not taken yet for this day</p>
      ) : !day ? (
        res.error ? (
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the attendance."}</p>
        ) : (
          <Skeleton className="h-24 rounded-xl" />
        )
      ) : instead ? (
        <p className="text-sm font-semibold text-foreground-muted">{instead === "Not taken" ? "Attendance not taken yet" : instead}</p>
      ) : (
        <div className="space-y-3">
          <dl className="grid grid-cols-4 gap-2">
            {COUNTS.map((c) => (
              <div key={c.status} className={cn("flex flex-col rounded-xl px-2 py-2 text-center", c.tone)}>
                <dt className="order-2 text-xs font-semibold">{c.label}</dt>
                <dd className="text-xl font-bold tabular-nums">{day.counts[c.status]}</dd>
              </div>
            ))}
          </dl>
          {absent.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-foreground-muted">Absent</p>
              <ul aria-label={`Absent in ${item.label}`} className="mt-1 flex flex-wrap gap-1.5">
                {absent.slice(0, NAMED).map((s) => (
                  <li key={s.id} className="rounded-lg border border-border bg-surface-muted px-2 py-1 text-xs font-semibold text-foreground">
                    {s.name}
                  </li>
                ))}
                {absent.length > NAMED && <li className="px-1 py-1 text-xs text-foreground-muted">{`+${absent.length - NAMED} more`}</li>}
              </ul>
            </div>
          )}
        </div>
      )}
    </DashCard>
  );
}
