import { useState } from "react";
import { CalendarCheck2, UserRoundCheck } from "lucide-react";
import { useMarkPresent } from "../../../hooks/useMarkPresent";
import { useGetMyAttendanceQuery, useGetMyMonthQuery } from "../../../redux/api/attendanceApi";
import { getApiError } from "../../../utils/apiErrors";
import { lateText, teacherLook } from "../../../utils/attendance";
import { clock12 } from "../../../utils/exams";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";
import { MyDays } from "../MyAttendanceCard";

/**
 * The teacher's own attendance as one of the figures on their home: today with "I am present" while it is open, an earlier day as it was kept,
 * nothing for a day to come. "My days" opens their month. A login that is not a staff member's has no tile.
 */
export function MyAttendanceTile({ date, today }: { date: string; today: string }) {
  const isToday = date === today;
  const past = date < today;
  const ofToday = useGetMyAttendanceQuery(undefined, { skip: !isToday });
  const ofMonth = useGetMyMonthQuery(date.slice(0, 7), { skip: !past });
  const { present, marking, modal } = useMarkPresent("teacher");
  const [showMonth, setShowMonth] = useState(false);
  const error = isToday ? ofToday.error : past ? ofMonth.error : undefined;
  if (getApiError(error)?.code === "NOT_STAFF_MEMBER") return null;

  const day = isToday ? ofToday.data?.data : undefined;
  const record = day ?? (past ? ofMonth.currentData?.data.row.records.find((r) => r.date === date) : undefined);
  const value = !record ? "–" : record.status === "pending" || record.status === "upcoming" ? "Not marked" : teacherLook(record.status).label;
  const came = record?.checkedInTime ? `Came ${clock12(record.checkedInTime)}${record.lateByMinutes ? ` · ${lateText(record.lateByMinutes)}` : ""}` : null;
  const hours = day?.school.start && day.school.end ? `School ${clock12(day.school.start)} to ${clock12(day.school.end)}` : null;
  const hint = came ?? day?.why ?? hours ?? (date > today ? "Not yet" : null);

  return (
    <section aria-label="My attendance" className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-surface p-3.5 shadow-card">
      <div className="flex min-w-0 items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
          <CalendarCheck2 className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block text-body-label">My attendance</span>
          {/* The whole word, never cut: a long one ("Added after school hours") is written smaller and goes to a second line. */}
          <span className={cn("mt-0.5 block", value.length > 12 ? "text-section-heading" : "text-stat-value")}>{value}</span>
          {hint && <span className="mt-0.5 block text-caption-subtle">{hint}</span>}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {day?.canCheckIn && (
          <Button size="sm" loading={marking} onClick={() => void present()}>
            {!marking && <UserRoundCheck className="size-4" aria-hidden />}
            I am present
          </Button>
        )}
        <button type="button" onClick={() => setShowMonth(true)} className="ml-auto cursor-pointer text-xs font-bold text-primary-deep hover:underline">
          My days
        </button>
      </div>
      {showMonth && <MyDays who="teacher" onClose={() => setShowMonth(false)} />}
      {modal}
    </section>
  );
}
