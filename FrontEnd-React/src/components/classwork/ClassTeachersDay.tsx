import { clock12 } from "../../utils/clock";
import { useState } from "react";
import { CalendarOff } from "lucide-react";
import { POST_WORDS } from "../../constants/classPosts";
import { useGetMyClassTeachersAttendanceQuery } from "../../redux/api/classroomApi";
import { getApiError } from "../../utils/apiErrors";
import { teacherLook } from "../../utils/attendance";
import { cn } from "../../utils/helpers";
import { todayInIndia } from "../../utils/students";
import { Card } from "../ui/Card";
import { DayStepper } from "../ui/DayStepper";
import { Field } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";

/** When the teachers of my class came on a day (Attendance > Teachers, 2026-12-03): to look at only, never a note or a leave's reason. */
export function ClassTeachersDay({ classId, sectionId }: { classId: string; sectionId: string | null }) {
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const res = useGetMyClassTeachersAttendanceQuery({ classId, sectionId, date }, { refetchOnMountOrArgChange: true });
  const day = res.currentData?.data;

  return (
    <section aria-label="Teachers' attendance of the day" className="space-y-4">
      <div role="search" aria-label="Choose the day">
        <Field id="class-teachers-day" label="Date" quiet hideLabel className="w-full sm:w-auto">
          <DayStepper id="class-teachers-day" label="Date" value={date} onChange={setDate} max={today} jump={{ label: "Today", value: today }} />
        </Field>
      </div>

      {!day ? (
        res.isFetching ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : (
          <Card className="px-5 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the teachers."}</Card>
        )
      ) : day.teachers.length === 0 ? (
        <Card className="px-5 py-8 text-center text-sm text-foreground-muted">No other teacher is given to this class yet</Card>
      ) : (
        <>
          {day.holiday && (
            <Card className="flex items-center gap-3 px-5 py-4 text-sm font-semibold text-foreground-muted">
              <CalendarOff className="size-5" aria-hidden />
              {`Holiday: ${day.holiday.title}`}
            </Card>
          )}
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
            <table aria-label="Teachers of the class" className="w-full min-w-[34rem] text-sm">
              <thead>
                <tr className="bg-surface-muted text-left text-xs font-bold uppercase tracking-wider text-foreground-muted">
                  <th scope="col" className="px-4 py-2.5">
                    Teacher
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Checked in
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {day.teachers.map((t) => {
                  const look = teacherLook(t.status);
                  return (
                    <tr key={t.teacherId}>
                      <td className="px-4 py-2.5">
                        <span className="block font-semibold text-foreground">{t.name}</span>
                        <span className="text-xs text-foreground-muted">{[t.post ? POST_WORDS[t.post] : null, t.subjects.join(", ")].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn("inline-flex rounded-full px-3 py-1 text-xs font-bold", look.tone)}>{look.label}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-foreground">{t.checkedInTime ? clock12(t.checkedInTime) : "–"}</span>
                        {!!t.lateByMinutes && <span className="ml-2 text-xs font-semibold text-warning">{`${t.lateByMinutes} min late`}</span>}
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
