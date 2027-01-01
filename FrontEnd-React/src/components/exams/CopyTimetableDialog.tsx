import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@heroui/react";
import type { ExamClassRef } from "../../types";
import { AppModal, CancelButton } from "../ui/AppModal";
import { Field } from "../ui/Field";
import { Select } from "../ui/Select";

/** Which class's timetable to copy into this one (2027-01-01, the owner): its rows open in the table, to be looked over and saved there. */
export function CopyTimetableDialog({ into, classes, onCopy, onClose }: { into: string; classes: (ExamClassRef & { papers: number })[]; onCopy: (classId: string) => void; onClose: () => void }) {
  const [from, setFrom] = useState(classes[0].id);
  return (
    <AppModal
      title={`Copy timetable to ${into}`}
      icon={Copy}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} />
          <Button
            variant="primary"
            onPress={() => {
              onCopy(from);
              onClose();
            }}
          >
            Copy
          </Button>
        </>
      }
    >
      <Field id="copy-from" label="Copy from">
        <Select id="copy-from" value={from} onChange={setFrom} options={classes.map((c) => ({ value: c.id, label: `${c.name} · ${c.papers} ${c.papers === 1 ? "subject" : "subjects"}` }))} />
      </Field>
    </AppModal>
  );
}
