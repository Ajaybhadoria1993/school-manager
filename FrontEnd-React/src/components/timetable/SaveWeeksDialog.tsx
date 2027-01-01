import { Save } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal, CancelButton } from "../ui/AppModal";

/** "Every week", or "Week 1, 2 and 4" when some week has a timetable of its own (which keeps it). */
const nameOf = (weeks: number[]) => (weeks.length === 4 ? "Every week" : `Week ${weeks.slice(0, -1).join(", ")} and ${weeks[weeks.length - 1]}`);

/**
 * Asked on Save in a week (2 to 4) that is the same as Week 1 (2026-12-31): the page opens on the week going on, so a change meant for every week
 * would otherwise be kept in this one only. `weeks`: Week 1 and the weeks that are the same as it.
 */
export function SaveWeeksDialog({ label, week, weeks, busy, onSave, onClose }: { label: string; week: number; weeks: number[]; busy: boolean; onSave: (week: number) => void; onClose: () => void }) {
  return (
    <AppModal
      title="Save for which weeks?"
      icon={Save}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy} />
          <Button variant="secondary" onPress={() => onSave(week)} isDisabled={busy}>
            Only Week {week}
          </Button>
          <Button variant="primary" onPress={() => onSave(1)} isDisabled={busy}>
            {nameOf(weeks)}
          </Button>
        </>
      }
    >
      <p className="text-sm font-semibold text-foreground">{label}</p>
    </AppModal>
  );
}
