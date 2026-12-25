import { useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal, ModalError } from "../ui/AppModal";

/**
 * Reset timetable (2026-12-25; the owner named the button, the owner: "click krke uss week ka uss class ka time table blank ho jaye; pehle are you sure puche; tick kro to sirf teacher
 * remove, wrna poora clear"): the week on screen is emptied, or with the box ticked only its teachers are taken away. It is saved at once.
 * `teachersToo`: the box is offered (not in a Mother teacher week, where the class teacher takes every period).
 * `weeks` (2026-12-25, the owner: "week 1 reset kiya to sirf week 1 ka ho; checkbox do week 2 week 3 week 4"): the other weeks that can be reset with
 * it (every other week: a week repeats each month, so one gone by this month is not over); a week not ticked keeps what it has. The one-day changes of the weeks reset go too (the owner: "ek din ke liye bhi ... wo bhi hat jayega").
 */
export function ClearWeekDialog({ label, week, weeks, teachersToo, onClear, onClose }: { label: string; week: number; weeks: number[]; teachersToo: boolean; onClear: (teachersOnly: boolean, alsoWeeks: number[]) => Promise<string | null>; onClose: () => void }) {
  const [teachersOnly, setTeachersOnly] = useState(false);
  const [also, setAlso] = useState<number[]>([]);
  // The main teachers of the subjects go only when Week 1 is reset too (2026-12-25, the owner: "Week 2 reset kiya to main teacher wahi rahe");
  // otherwise a period goes back to its subject's main teacher.
  const mainToo = week === 1 || also.includes(1);
  const teachersText = mainToo ? "every period loses its teacher. The subjects stay." : "every period goes back to its subject's main teacher. The subjects stay.";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function clear() {
    setBusy(true);
    setError(null);
    const failed = await onClear(teachersOnly, also);
    setBusy(false);
    if (failed) setError(failed);
    else onClose();
  }

  return (
    <AppModal
      title="Are you sure?"
      icon={Eraser}
      tone="danger"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" isPending={busy} onPress={() => void clear()}>
            {teachersOnly ? "Remove the teachers" : "Reset timetable"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {teachersOnly ? `${label}: ${teachersText}` : `${label}: every subject and teacher is taken out.`} Its one-day changes are removed too.
      </p>
      {weeks.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-foreground">Reset these weeks too</span>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {weeks.map((w) => (
              <label key={w} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input type="checkbox" className="size-4 accent-primary" checked={also.includes(w)} onChange={(e) => setAlso((list) => (e.target.checked ? [...list, w].sort() : list.filter((x) => x !== w)))} />
                Week {w}
              </label>
            ))}
          </div>
        </div>
      )}
      {teachersToo && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={teachersOnly} onChange={(e) => setTeachersOnly(e.target.checked)} />
          Only remove the teachers
        </label>
      )}
      <ModalError message={error} />
    </AppModal>
  );
}
