import { useRef, useState } from "react";
import type { DaysOf } from "../components/attendance/TeacherDaysDialog";
import { MarkPresentDialog, UndoPresentDialog } from "../components/attendance/MarkPresentDialogs";
import { useResultModal } from "../components/ui/ResultModal";
import { useMarkMePresentMutation, useMarkMeStaffPresentMutation, useUndoMePresentMutation, useUndoMeStaffPresentMutation } from "../redux/api/attendanceApi";
import type { MyDay } from "../types/attendance";
import { getApiError } from "../utils/apiErrors";
import { lateText } from "../utils/attendance";
import { readSpot } from "../utils/deviceLocation";
import { clock12 } from "../utils/exams";

/**
 * "I am present": asked first with a tick (a second one on a day of leave, 2026-12-08), one mark however often it is pressed, ending in a window
 * that says what happened; and taking it back, with why, for 30 minutes. Render `modal` once.
 */
export function useMarkPresent(who: DaysOf) {
  const [markTeacher, teacherMark] = useMarkMePresentMutation();
  const [markStaff, staffMark] = useMarkMeStaffPresentMutation();
  const [undoTeacher, teacherUndo] = useUndoMePresentMutation();
  const [undoStaff, staffUndo] = useUndoMeStaffPresentMutation();
  const mark = who === "staff" ? markStaff : markTeacher;
  const undo = who === "staff" ? undoStaff : undoTeacher;
  const marking = who === "staff" ? staffMark.isLoading : teacherMark.isLoading;
  const undoing = who === "staff" ? staffUndo.isLoading : teacherUndo.isLoading;
  const result = useResultModal();
  const sending = useRef(false);
  const [asking, setAsking] = useState<MyDay | null>(null);
  const [takingBack, setTakingBack] = useState<MyDay | null>(null);

  /** Sends the mark. A school with a map pin answers that it needs the location: it is read then, and the mark sent again. */
  async function send(evenOnLeave: boolean) {
    const body = evenOnLeave ? { evenOnLeave } : undefined;
    try {
      return await mark(body).unwrap();
    } catch (err) {
      if (getApiError(err)?.code !== "LOCATION_NEEDED") throw err;
      return mark({ ...body, location: await readSpot() }).unwrap();
    }
  }

  async function present(evenOnLeave: boolean) {
    if (sending.current) return;
    sending.current = true;
    try {
      const saved = (await send(evenOnLeave)).data;
      const at = saved.checkedInTime ? clock12(saved.checkedInTime) : "";
      const late = saved.status === "late" ? ` ${lateText(saved.lateByMinutes)}.` : "";
      if (saved.alreadyMarked) result.done("You are already marked present", `You were marked at ${at}.${late}`);
      else result.done("You are marked present", `Marked at ${at}.${late} Marked by mistake? You can take it back for 30 minutes.`);
    } catch (err) {
      // A location that could not be read says so itself.
      result.failed("Could not mark you present", getApiError(err)?.message ?? (err instanceof Error ? err.message : "Please try again."));
    } finally {
      sending.current = false;
      setAsking(null);
    }
  }

  async function takeBack(reason: string) {
    try {
      await undo({ reason }).unwrap();
      result.done("Your present is taken back", "Today is not marked now. The school sees why.");
    } catch (err) {
      result.failed("Could not take it back", getApiError(err)?.message ?? "Please try again.");
    } finally {
      setTakingBack(null);
    }
  }

  const modal = (
    <>
      {asking && <MarkPresentDialog day={asking} busy={marking} onClose={() => setAsking(null)} onConfirm={(evenOnLeave) => void present(evenOnLeave)} />}
      {takingBack && <UndoPresentDialog day={takingBack} busy={undoing} onClose={() => setTakingBack(null)} onConfirm={(reason) => void takeBack(reason)} />}
      {result.modal}
    </>
  );

  return { ask: setAsking, askUndo: setTakingBack, marking, modal };
}
