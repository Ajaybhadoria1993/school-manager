import { useState } from "react";
import { CalendarCheck } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { Button } from "../../ui/Button";
import { StudentAttendanceDialog } from "./StudentAttendanceDialog";

/** On a student's page, at the top: opens their attendance for the session. For whoever may see students' attendance; a year that is over is read the same. */
export function StudentAttendanceButton({ studentId }: { studentId: string }) {
  const can = useCan();
  const [open, setOpen] = useState(false);
  if (!can("attendance.view")) return null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <CalendarCheck className="size-4" aria-hidden />
        Attendance
      </Button>
      {open && <StudentAttendanceDialog studentId={studentId} onClose={() => setOpen(false)} />}
    </>
  );
}
