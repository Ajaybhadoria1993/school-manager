import { useState } from "react";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useSetStaffDayMutation, useSetTeacherDayMutation, useUndoStaffDayMutation, useUndoTeacherDayMutation } from "../../redux/api/attendanceApi";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import type { TeacherDayInput } from "../../types";
import { useToast } from "../ui/toast-context";
import type { PersonMark, SheetMarking } from "./PeopleSheetTable";

/** What a click sends: P and H are on time with no "came at"; L is "came now" (today); A and Lv as they are. */
const BODY: Record<PersonMark, Pick<TeacherDayInput, "status" | "noTime">> = {
  present: { status: "present", noTime: true },
  late: { status: "present" },
  half_day: { status: "half_day", noTime: true },
  absent: { status: "absent" },
  leave: { status: "leave" },
};

/**
 * The marks of the Teacher and Staff sheets (2026-12-26, the owner: the reception marks the ones who do not use the app or the QR): only for one
 * day, only for whoever has `attendance.markPeople` (the school admin and the principal always), never while a year that is over is open. The
 * sheet reads again by itself (the mutation invalidates it); a refusal (a day they marked themselves, a holiday) is said in a toast.
 */
export function usePeopleMarking(kind: "teacher" | "staff", date: string | null): SheetMarking | undefined {
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const { push } = useToast();
  const [setTeacherDay] = useSetTeacherDayMutation();
  const [setStaffDay] = useSetStaffDayMutation();
  const [undoTeacherDay] = useUndoTeacherDayMutation();
  const [undoStaffDay] = useUndoStaffDayMutation();
  const [busy, setBusy] = useState<string | null>(null);
  if (!date || readOnly || !can("attendance.markPeople")) return undefined;

  return {
    date,
    today: todayInIndia(),
    busy,
    onMark: async (row, mark, details) => {
      setBusy(row.id);
      try {
        // The reason goes as the day's note; a leave of many days has its last day.
        const body = { ...BODY[mark], date: details?.date ?? date, ...(details?.note ? { note: details.note } : {}), ...(details?.toDate ? { toDate: details.toDate } : {}) };
        if (kind === "teacher") await setTeacherDay({ teacherId: row.id, ...body }).unwrap();
        else await setStaffDay({ staffId: row.id, ...body }).unwrap();
        return true;
      } catch (err) {
        push("error", getApiError(err)?.message ?? "Could not save the attendance. Please try again.");
        return false;
      } finally {
        setBusy(null);
      }
    },
    onUndo: async (row) => {
      setBusy(row.id);
      try {
        if (kind === "teacher") await undoTeacherDay({ teacherId: row.id, date }).unwrap();
        else await undoStaffDay({ staffId: row.id, date }).unwrap();
      } catch (err) {
        push("error", getApiError(err)?.message ?? "Could not undo. Please try again.");
      } finally {
        setBusy(null);
      }
    },
  };
}
