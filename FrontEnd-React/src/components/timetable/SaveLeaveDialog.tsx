import { Save } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal } from "../ui/AppModal";

/** Asked on leaving a class's week with changes that are not saved (2026-12-11): save them and go on, go without them, or stay. */
export function SaveLeaveDialog({ label, busy, onSave, onLeave, onClose }: { label: string; busy: boolean; onSave: () => void; onLeave: () => void; onClose: () => void }) {
  return (
    <AppModal
      title="Save the timetable?"
      icon={Save}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="tertiary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="secondary" onPress={onLeave} isDisabled={busy}>
            Leave without saving
          </Button>
          <Button variant="primary" onPress={onSave} isPending={busy}>
            Save
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">{`${label}: your changes are not saved. If you leave without saving, they are lost.`}</p>
    </AppModal>
  );
}
