import { FeatureGate } from "../../../features/FeatureGate";
import { useState } from "react";
import { CalendarCheck2, UserRoundCheck } from "lucide-react";
import { useMarkPresent } from "../../../hooks/useMarkPresent";
import { useGetMyAttendanceQuery, useGetMyMonthQuery } from "../../../redux/api/attendanceApi";
import { getApiError } from "../../../utils/apiErrors";
import { lateText, teacherLook } from "../../../utils/attendance";
import { clock12 } from "../../../utils/exams";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";
import { PersonAttendanceDialog } from "../../attendance/PersonAttendanceDialog";
import { MyDays } from "../MyAttendanceCard";
import { STAT_FRAME, STAT_VALUE, StatHead } from "./StatCard";

/** The colour of the day's word and of the card's icon. */
const TONES: Record<string, { word: string; icon: string }> = {
  present: { word: "text-success", icon: "bg-success-soft text-success" },
  late: { word: "text-warning", icon: "bg-warning-soft text-warning" },
  half_day: { word: "text-half", icon: "bg-half-soft text-half" },
  absent: { word: "text-danger", icon: "bg-danger-soft text-danger" },
  leave: { word: "text-info", icon: "bg-info-soft text-info" },
};
const QUIET = { word: "text-foreground", icon: "bg-primary-soft text-primary" };

/**
 * The teacher's own attendance as one of the figures on their home: today with "I am present" while it is open, an earlier day as it was kept,
 * nothing for a day to come. "My days" opens their month. A login that is not a staff member's has no tile.
 */
export function MyAttendanceTile({ date, today }: { date: string; today: string }) {
  const isToday = date === today;
  const past = date < today;
  const ofToday = useGetMyAttendanceQuery(undefined, { skip: !isToday });
  const ofMonth = useGetMyMonthQuery(date.slice(0, 7), { skip: !past });
  const { ask, askUndo, marking, modal } = useMarkPresent("teacher");
  const [showMonth, setShowMonth] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const error = isToday ? ofToday.error : past ? ofMonth.error : undefined;
  if (getApiError(error)?.code === "NOT_STAFF_MEMBER") return null;

  const day = isToday ? ofToday.data?.data : undefined;
  const record = day ?? (past ? ofMonth.currentData?.data.row.records.find((r) => r.date === date) : undefined);
  const value = !record ? "–" : record.status === "pending" || record.status === "upcoming" ? "Not marked" : teacherLook(record.status).label;
  const came = record?.checkedInTime ? `Came ${clock12(record.checkedInTime)}${record.lateByMinutes ? ` · ${lateText(record.lateByMinutes)}` : ""}` : null;
  const hours = day?.school.start && day.school.end ? `School ${clock12(day.school.start)} to ${clock12(day.school.end)}` : null;
  const hint = came ?? day?.why ?? hours ?? (date > today ? "Not yet" : null);

  const tone = (record && TONES[record.status]) || QUIET;

  return (
    <FeatureGate feature="teacherAttendance" className="grid">
    <section aria-label="My attendance" className={STAT_FRAME}>
      <StatHead icon={<CalendarCheck2 className="size-[18px]" />} iconClass={tone.icon} label="My attendance" />
      {/* The whole word, never cut: a long one ("Added after school hours") is written smaller and goes to a second line. */}
      <span className={value.length > 12 ? "mt-3 block text-section-heading" : cn(STAT_VALUE, tone.word)}>{value}</span>
      {hint && <span className="mt-1 block text-caption-subtle">{hint}</span>}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
        {day?.canCheckIn && day.method === "qr" && <span className="text-xs font-semibold text-primary-deep">Scan the QR in the app</span>}
        {day?.canCheckIn && day.method !== "qr" && (
          <Button size="sm" loading={marking} onClick={() => ask(day)}>
            {!marking && <UserRoundCheck className="size-4" aria-hidden />}
            I am present
          </Button>
        )}
        {day?.undoUntil && (
          <button type="button" onClick={() => askUndo(day)} className="cursor-pointer text-xs font-bold text-danger hover:underline">
            Marked by mistake?
          </button>
        )}
        <button type="button" onClick={() => setShowSummary(true)} className="ml-auto cursor-pointer text-xs font-bold text-primary-deep hover:underline">
          Summary
        </button>
        <button type="button" onClick={() => setShowMonth(true)} className="cursor-pointer text-xs font-bold text-primary-deep hover:underline">
          My days <span aria-hidden>→</span>
        </button>
      </div>
      {showMonth && <MyDays who="teacher" onClose={() => setShowMonth(false)} />}
      {showSummary && <PersonAttendanceDialog kind="me" onClose={() => setShowSummary(false)} />}
      {modal}
    </section>
    </FeatureGate>
  );
}
