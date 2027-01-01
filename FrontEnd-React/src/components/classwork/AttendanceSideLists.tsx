import { dayRange, daysWord } from "../../utils/calendar";
import { cn } from "../../utils/helpers";
import type { AttendanceSheet, AttendanceStatus } from "../../types";
import { MARKS } from "../attendance/marks";
import { StudentAvatar } from "../students/StudentAvatar";
import { StudentTags } from "../students/StudentTags";

export interface NotHere {
  id: string;
  name: string;
  admissionNumber: string;
  status: AttendanceStatus;
  /** "Absent · Not informed", "Late · Rain". */
  note: string;
}

const CARD = "rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-card";

/** Under the ring: who did not come on time and why, and the leave still to come. */
export function AttendanceSideLists({ notHere, upcoming }: { notHere: NotHere[]; upcoming: NonNullable<AttendanceSheet["upcomingLeaves"]> }) {
  return (
    <>
      <section aria-label="Absent, late and leave" className={CARD}>
        <h3 className="text-base font-semibold text-foreground">Absent, late and leave</h3>
        {notHere.length === 0 ? (
          <p className="mt-3 text-sm text-foreground-muted">Everyone is here</p>
        ) : (
          <ul className="mt-3 max-h-72 space-y-3 overflow-y-auto">
            {notHere.map((child) => (
              <li key={child.id} className="flex items-center gap-2.5">
                <StudentAvatar name={child.name} seed={child.admissionNumber} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center text-sm font-semibold text-foreground">
<span className="truncate">{child.name}</span>
<StudentTags id={child.id} />
</span>
                  <span className="block truncate text-xs text-foreground-muted">{child.note}</span>
                </span>
                <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", MARKS.find((m) => m.value === child.status)?.dot)} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {upcoming.length > 0 && (
        <section className={CARD}>
          <h3 className="text-base font-semibold text-foreground">Coming leave</h3>
          <ul aria-label="Leave coming up" className="mt-3 max-h-60 space-y-3 overflow-y-auto">
            {upcoming.map((leave) => (
              <li key={leave.id}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">{leave.name}</span>
                  {leave.status === "pending" && <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-bold text-warning">Asked</span>}
                </span>
                <span className="block text-xs text-foreground-muted">{`${dayRange(leave.fromDate, leave.toDate)} (${daysWord(leave.days)}) · ${leave.reason}`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
