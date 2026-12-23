import { FeatureGate } from "../../features/FeatureGate";
import { useState } from "react";
import { CalendarCheck2, UserRoundCheck } from "lucide-react";
import { useGetMyAttendanceQuery, useGetMyMonthQuery, useGetMyStaffDayQuery, useGetMyStaffMonthQuery } from "../../redux/api/attendanceApi";
import { useMarkPresent } from "../../hooks/useMarkPresent";
import { getApiError } from "../../utils/apiErrors";
import { lateText, teacherLook } from "../../utils/attendance";
import { clock12, weekdayDay } from "../../utils/exams";
import { cn } from "../../utils/helpers";
import { Button as HeroButton } from "@heroui/react";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { TeacherDaysDialog, type DaysOf } from "../attendance/TeacherDaysDialog";
import { PersonAttendanceDialog } from "../attendance/PersonAttendanceDialog";

/**
 * A teacher's own attendance, on their home (2026-11-06), and a staff member's on theirs (`who="staff"`, 2026-11-22). Nobody takes it: they mark
 * themselves present, here, and the time is kept for the school. The card says what today is for them (not marked yet, present with the time,
 * late and by how much, a holiday, a day off, absent because school ended) and, while it is open, has one button. Every mark ends in a window that
 * says what happened. A login that is not a staff member's (one who also teaches signs in as a teacher and uses that card) shows no card.
 */
export function MyAttendanceCard({ who = "teacher" }: { who?: DaysOf }) {
  const teacherDay = useGetMyAttendanceQuery(undefined, { skip: who !== "teacher" });
  const staffDay = useGetMyStaffDayQuery(undefined, { skip: who !== "staff" });
  const res = who === "staff" ? staffDay : teacherDay;
  const { ask, askUndo, marking, modal } = useMarkPresent(who);
  const day = res.data?.data;
  // The teacher's own month is read only when they ask for it (the card itself is one read).
  const [showMonth, setShowMonth] = useState(false);
  // The whole session with the paid leave (2026-12-23).
  const [showSummary, setShowSummary] = useState(false);

  if (getApiError(res.error)?.code === "NOT_STAFF_MEMBER") return null;

  return (
    <FeatureGate feature={who === "teacher" ? "teacherAttendance" : "staffAttendance"} className="block">
    <section aria-label="My attendance" className="space-y-3">
      <h2 className="text-section-heading flex items-center gap-2">
        <CalendarCheck2 className="size-5 text-primary" aria-hidden />
        My attendance
      </h2>
      {res.isLoading ? (
        <Skeleton className="h-28 rounded-2xl" />
      ) : !day ? (
        <Card className="px-5 py-6 text-center text-sm text-foreground-muted">{getApiError(res.error)?.message ?? "Could not load your attendance."}</Card>
      ) : (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground-muted">{weekdayDay(day.date)}</p>
            <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-foreground">
              {day.status === "pending" || day.status === "upcoming" ? (
                "Not marked yet"
              ) : (
                <span className={cn("inline-flex h-7 items-center rounded-full px-3 text-sm font-bold", teacherLook(day.status).tone)}>{teacherLook(day.status).label}</span>
              )}
              {day.checkedInTime && <span className="text-base font-semibold text-foreground">{clock12(day.checkedInTime)}</span>}
              {day.checkedInTime && day.lateByMinutes !== null && <span className="text-sm font-semibold text-foreground-muted">{lateText(day.lateByMinutes)}</span>}
            </p>
            {day.checkedOutTime && <p className="text-sm font-semibold text-foreground">{[`Left at ${clock12(day.checkedOutTime)}`, day.leftReason].filter(Boolean).join(" · ")}</p>}
            {day.why && <p className="text-sm text-foreground-muted">{day.why}</p>}
            {day.school.start && day.school.end && (
              <p className="text-sm text-foreground-muted">
                School {clock12(day.school.start)} to {clock12(day.school.end)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="lg" onClick={() => setShowMonth(true)}>
              My days
            </Button>
            <Button variant="outline" size="lg" onClick={() => setShowSummary(true)}>
              Session summary
            </Button>
            {day.undoUntil && (
              <Button variant="outline" size="lg" onClick={() => askUndo(day)}>
                Marked by mistake?
              </Button>
            )}
            {day.canCheckIn && day.method === "qr" && <p className="text-sm font-semibold text-primary-deep">Scan the school's QR code in the app</p>}
            {day.canCheckIn && day.method !== "qr" && (
              <Button size="lg" loading={marking} onClick={() => ask(day)}>
                {!marking && <UserRoundCheck className="size-4" aria-hidden />}
                I am present
              </Button>
            )}
          </div>
        </Card>
      )}
      {showMonth && <MyDays who={who} onClose={() => setShowMonth(false)} />}
      {showSummary && <PersonAttendanceDialog kind="me" onClose={() => setShowSummary(false)} />}
      {modal}
    </section>
    </FeatureGate>
  );
}

/** My month: each day that counts with what it was and the time (read only). Asked for when it is opened. */
export function MyDays({ who, onClose }: { who: DaysOf; onClose: () => void }) {
  const teacherMonth = useGetMyMonthQuery(undefined, { skip: who !== "teacher" });
  const staffMonth = useGetMyStaffMonthQuery(undefined, { skip: who !== "staff" });
  const res = who === "staff" ? staffMonth : teacherMonth;
  const month = res.data?.data;
  if (!month) {
    return (
      <AppModal title="My attendance" icon={CalendarCheck2} onClose={onClose} footer={<HeroButton variant="primary" onPress={onClose}>Close</HeroButton>}>
        {res.error ? <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load your days."}</p> : <Skeleton className="h-32 rounded-xl" />}
      </AppModal>
    );
  }
  return <TeacherDaysDialog teacher={month.row} title="My attendance" onClose={onClose} />;
}
