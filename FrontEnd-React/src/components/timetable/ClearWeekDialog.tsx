import { useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal, ModalError } from "../ui/AppModal";

/**
 * Reset timetable (2026-12-25; the owner named the button, the owner: "click krke uss week ka uss class ka time table blank ho jaye; pehle are you sure puche; tick kro to sirf teacher
 * remove, wrna poora clear"): the week on screen is emptied, or with the box ticked only its teachers are taken away. It is saved at once.
 * `teachersToo`: the box is offered (not in a Mother teacher week, where the class teacher takes every period).
 */
export function ClearWeekDialog({ label, teachersToo, onClear, onClose }: { label: string; teachersToo: boolean; onClear: (teachersOnly: boolean) => Promise<string | null>; onClose: () => void }) {
  const [teachersOnly, setTeachersOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function clear() {
    setBusy(true);
    setError(null);
    const failed = await onClear(teachersOnly);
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
        {teachersOnly ? `${label}: every period of this week loses its teacher. The subjects stay.` : `${label}: every subject and teacher of this week is taken out.`}
      </p>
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
