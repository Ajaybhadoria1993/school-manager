import { useGetMyYearSummaryQuery, useGetStaffYearSummaryQuery, useGetTeacherYearSummaryQuery } from "../../redux/api/attendanceApi";
import type { PersonYearSummary } from "../../types";
import { daysWord } from "../../utils/calendar";
import { YearAttendanceDialog, type Stretch, type YearView } from "./YearAttendanceDialog";

/** A teacher's or staff member's stretch also says the days that are not theirs to count (the session's carries the reasons). */
interface PersonStretch extends Stretch {
  leave: number;
  notCounted: number;
  beforeJoining?: number;
  noLogin?: number;
  off?: number;
}

function viewOf(data: PersonYearSummary): YearView<PersonStretch> {
  return {
    name: data.person.name,
    year: data.year,
    from: data.from,
    to: data.to,
    yearly: { total: data.workingDays.total, gone: data.workingDays.sofar, present: data.present, absent: data.absent, leave: data.leave, notCounted: data.notCounted, beforeJoining: data.beforeJoining, noLogin: data.noLogin, off: data.off, percent: data.percent },
    paidLeave: data.paidLeave,
    months: data.months.map((m) => ({ month: m.month, total: m.total, gone: m.gone, present: m.present, absent: m.absent, leave: m.leave, paidLeave: m.paidLeave, unpaidLeave: m.unpaidLeave, halfDays: m.halfDays, halvesPaid: m.halvesPaid, paidFromHalfDays: m.paidFromHalfDays, paidLeftInMonth: m.paidLeftInMonth, notCounted: m.notCounted, percent: m.percent })),
    notes: (s) => {
      const paid = data.paidLeave;
      // What the school's paid leave rule says that the figures do not: the limit a month, and the half days.
      const rule = paid
        ? [
            paid.perMonth !== null ? `Paid leave is at most ${daysWord(paid.perMonth)} a month.` : null,
            paid.halfDays > 0 && paid.halfDayUsesLeave ? `${paid.halfDays} half ${paid.halfDays === 1 ? "day takes" : "days take"} half a day of paid leave each.` : null,
            paid.halfDays > 0 && paid.halfDayCut > 0 ? `A half day not covered by paid leave costs ${paid.halfDayCut === 1 ? "a whole" : "half a"} day's pay.` : null,
          ].filter((n): n is string => !!n)
        : [];
      if (s.notCounted === 0) return rule;
      // The whole session knows why; a month only says how many.
      const why = [
        s.beforeJoining ? `${daysWord(s.beforeJoining)} before they joined or were added to the app` : null,
        s.noLogin ? `${daysWord(s.noLogin)} with no login to mark with` : null,
        s.off ? `${daysWord(s.off)} off` : null,
      ].filter((n): n is string => !!n);
      return [...rule, why.length > 0 ? `Not counted: ${why.join(", ")}.` : `${daysWord(s.notCounted)} are not counted for ${data.person.name}.`];
    },
  };
}

/** A teacher's or a staff member's attendance for the session: working days, the ones gone, present, absent and leave in them, yearly or one month. */
export function PersonAttendanceDialog({ kind, id, onClose }: { kind: "teacher" | "staff" | "me"; id?: string; onClose: () => void }) {
  const teacher = useGetTeacherYearSummaryQuery(id ?? "", { skip: kind !== "teacher" });
  const staff = useGetStaffYearSummaryQuery(id ?? "", { skip: kind !== "staff" });
  // "me": the signed-in teacher's or staff member's own session.
  const mine = useGetMyYearSummaryQuery(undefined, { skip: kind !== "me" });
  const res = kind === "teacher" ? teacher : kind === "staff" ? staff : mine;
  return <YearAttendanceDialog data={res.data ? viewOf(res.data.data) : undefined} error={res.error} onClose={onClose} />;
}
