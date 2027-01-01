import { useState } from "react";
import { Link } from "react-router";
import { CalendarOff, ClipboardCheck } from "lucide-react";
import { useGetMyClassAttendanceQuery } from "../../redux/api/classroomApi";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { MARKS, SUMMARY_LINES } from "../attendance/marks";
import { StudentAvatar } from "../students/StudentAvatar";
import { Card } from "../ui/Card";
import { DayStepper } from "../ui/DayStepper";
import { Field } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { StudentTags } from "../students/StudentTags";

const markOf = (status: string) => MARKS.find((m) => m.value === status);

function Notice({ children }: { children: string }) {
  return (
    <Card className="flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground-muted">
      <CalendarOff className="size-5" aria-hidden />
      {children}
    </Card>
  );
}

/**
 * Who came in one of my classes on a day, to look at only (My class > Attendance, 2026-12-03). A day nobody took shows "Not marked", never
 * Present. For a class whose attendance I take there is a way to the page that takes it.
 */
export function MyClassCame({ classId, sectionId, canTake }: { classId: string; sectionId: string | null; canTake: boolean }) {
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const res = useGetMyClassAttendanceQuery({ classId, sectionId, date }, { refetchOnMountOrArgChange: true });
  const day = res.currentData?.data;
  const marked = !!day && day.students.some((s) => s.status);

  return (
    <section aria-label="Attendance of the day" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="search" aria-label="Choose the day">
          <Field id="my-class-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
            <DayStepper id="my-class-day" label="Date" value={date} onChange={setDate} max={today} jump={{ label: "Today", value: today }} />
          </Field>
        </div>
        {canTake && (
          <Link
            to={`/class-attendance?class=${classId}:${sectionId ?? ""}`}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange px-4 text-sm font-semibold text-white hover:bg-orange-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
          >
            <ClipboardCheck className="size-4" aria-hidden />
            Take attendance
          </Link>
        )}
      </div>

      {!day ? (
        res.isFetching ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the attendance."}</Card>
        )
      ) : day.holiday && !marked ? (
        <Notice>{`Holiday: ${day.holiday.title}`}</Notice>
      ) : day.closed && !marked ? (
        <Notice>The school is closed on this day</Notice>
      ) : day.students.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No student is in this class yet</Card>
      ) : (
        <>
          {day.saved || marked ? (
            <div className="flex flex-wrap gap-2">
              {SUMMARY_LINES.map((line) => (
                <span key={line.value} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm font-bold text-foreground shadow-card">
                  <span aria-hidden className={cn("size-2.5 rounded-full", markOf(line.value)?.dot)} />
                  {`${line.label}: ${day.counts[line.value]}`}
                </span>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-warning-line bg-warning-soft px-4 py-2 text-sm font-semibold text-warning">Attendance is not taken for this day yet</p>
          )}
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
            <table aria-label="Who came" className="w-full text-sm">
              <thead>
                <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
                  <th scope="col" className="w-16 px-4 py-2.5">
                    Roll
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Student
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Mark
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {day.students.map((s, index) => {
                  const mark = s.status ? markOf(s.status) : undefined;
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-2 font-semibold text-foreground-muted">{String(s.rollNumber ?? index + 1).padStart(2, "0")}</td>
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-3">
                          <StudentAvatar name={s.name} seed={s.admissionNumber} size="sm" />
                          <span className="min-w-0">
                            <span className="flex min-w-0 items-center font-semibold text-foreground">
<span className="truncate">{s.name}</span>
<StudentTags id={s.id} />
</span>
                            <span className="text-xs text-foreground-muted">{s.admissionNumber}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right">
                        {mark ? (
                          <span className={cn("inline-flex rounded-full border px-3 py-1 text-xs font-bold", mark.on)}>{mark.label}</span>
                        ) : (
                          <span className="text-xs text-foreground-muted">Not marked</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
