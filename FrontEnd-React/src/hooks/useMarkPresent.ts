import { useRef } from "react";
import type { DaysOf } from "../components/attendance/TeacherDaysDialog";
import { useResultModal } from "../components/ui/ResultModal";
import { useMarkMePresentMutation, useMarkMeStaffPresentMutation } from "../redux/api/attendanceApi";
import { getApiError } from "../utils/apiErrors";
import { lateText } from "../utils/attendance";
import { clock12 } from "../utils/exams";

/** "I am present": one mark however often it is pressed, ending in a window that says what happened. */
export function useMarkPresent(who: DaysOf) {
  const [markTeacher, teacherMark] = useMarkMePresentMutation();
  const [markStaff, staffMark] = useMarkMeStaffPresentMutation();
  const mark = who === "staff" ? markStaff : markTeacher;
  const marking = who === "staff" ? staffMark.isLoading : teacherMark.isLoading;
  const result = useResultModal();
  const sending = useRef(false);

  async function present() {
    if (sending.current) return;
    sending.current = true;
    try {
      const saved = (await mark().unwrap()).data;
      const at = saved.checkedInTime ? clock12(saved.checkedInTime) : "";
      const late = saved.status === "late" ? ` ${lateText(saved.lateByMinutes)}.` : "";
      if (saved.alreadyMarked) result.done("You are already marked present", `You were marked at ${at}.${late}`);
      else result.done("You are marked present", `Marked at ${at}.${late}`);
    } catch (err) {
      result.failed("Could not mark you present", getApiError(err)?.message ?? "Please try again.");
    } finally {
      sending.current = false;
    }
  }

  return { present, marking, modal: result.modal };
}
