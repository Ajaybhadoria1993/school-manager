import { useState } from "react";
import { BellRing, Check } from "lucide-react";
import { useRemindTeacherMutation } from "../../redux/api/classroomApi";
import { ConfirmModal } from "../classes/ConfirmModal";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/**
 * Asks one teacher now for what they have not given on this day (docs/teaching-progress.md > The diary reminder): asked once more first, then
 * it rings their bell and phone. `owed` is what they are asked for, a line per class. The server decides what is asked and refuses a second
 * time within half an hour.
 */
export function RemindTeacher({ teacherId, name, date, owed }: { teacherId: string; name: string; date: string; owed: string[] }) {
  const [remind] = useRemindTeacherMutation();
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  const { push } = useToast();

  async function send() {
    await remind({ teacherId, date }).unwrap();
    setSent(true);
    push("success", `${name} is reminded`);
  }

  return (
    <>
      <Button variant="outline" size="sm" disabled={sent} aria-label={sent ? `${name} is reminded` : `Remind ${name}`} onClick={() => setAsking(true)}>
        {sent ? <Check className="size-4 text-success" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
        {sent ? "Reminded" : "Remind"}
      </Button>
      {asking && (
        <ConfirmModal title={`Remind ${name}?`} confirmLabel="Send" tone="primary" icon={BellRing} onConfirm={send} onClose={() => setAsking(false)}>
          <p>Not given yet:</p>
          <ul className="max-h-60 space-y-1 overflow-y-auto font-semibold text-foreground">
            {owed.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </ConfirmModal>
      )}
    </>
  );
}
