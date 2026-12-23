import { YearAttendanceDialog, type Stretch, type YearView } from "../../attendance/YearAttendanceDialog";
import { useGetStudentYearSummaryQuery } from "../../../redux/api/attendanceApi";
import type { StudentYearSummary } from "../../../types";
import { formatDay } from "../../../utils/academicYear";
import { daysWord } from "../../../utils/calendar";

/** What a child's stretch adds: the days nobody took, and the days before they joined (not theirs). */
interface ChildStretch extends Stretch {
  leave: number;
  notTaken: number;
  beforeJoining: number;
}

function viewOf(data: StudentYearSummary): YearView<ChildStretch> {
  return {
    name: data.student.name,
    year: data.year,
    from: data.from,
    to: data.to,
    yearly: { total: data.workingDays.total, gone: data.workingDays.sofar, present: data.present, absent: data.absent, leave: data.leave, notTaken: data.notTaken, beforeJoining: data.beforeJoining, percent: data.percent },
    months: data.months.map((m) => ({ month: m.month, total: m.total, gone: m.gone, present: m.present, absent: m.absent, leave: m.leave, notTaken: m.notTaken, beforeJoining: m.beforeJoining, percent: m.percent })),
    notes: (s) => [
      s.notTaken > 0 ? `Attendance was not taken for ${daysWord(s.notTaken)}.` : null,
      s.beforeJoining > 0 && data.joined ? `Joined on ${formatDay(data.joined)}: ${daysWord(s.beforeJoining)} before that ${s.beforeJoining === 1 ? "is" : "are"} not counted for ${data.student.name}.` : null,
    ].filter((n): n is string => !!n),
  };
}

/** A child's attendance for the session: the school's working days of it, the ones gone so far, present and absent in them, yearly or one month. */
export function StudentAttendanceDialog({ studentId, onClose }: { studentId: string; onClose: () => void }) {
  const res = useGetStudentYearSummaryQuery(studentId);
  return <YearAttendanceDialog data={res.data ? viewOf(res.data.data) : undefined} error={res.error} onClose={onClose} />;
}
