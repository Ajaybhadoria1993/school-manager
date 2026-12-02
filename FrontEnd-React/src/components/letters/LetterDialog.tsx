import { useState } from "react";
import { Ban } from "lucide-react";
import { LETTER_NAMES } from "../../constants/letters";
import { useCancelLetterMutation, useGetLetterQuery, useGetMyLetterQuery } from "../../redux/api/lettersApi";
import type { Letter } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { DocumentDialog } from "../documents/DocumentDialog";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Textarea } from "../ui/Input";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { LetterView } from "./LetterView";

/**
 * One letter, to read and download (the browser's print window saves it as a PDF). `mine`: the signed-in person's own. `made`: the letter just made, so
 * it is shown without asking for it again. With `mayCancel`, a valid letter can be cancelled with a reason.
 */
export function LetterDialog({ id, mine = false, made, mayCancel = false, onClose }: { id: string; mine?: boolean; made?: Letter; mayCancel?: boolean; onClose: () => void }) {
  const school = useGetLetterQuery(id, { skip: mine || made !== undefined });
  const own = useGetMyLetterQuery(id, { skip: !mine });
  const res = mine ? own : school;
  const letter = made ?? res.currentData?.data;
  const [cancelling, setCancelling] = useState(false);

  if (cancelling && letter) return <CancelLetterDialog letter={letter} onKeep={() => setCancelling(false)} onCancelled={onClose} />;
  return (
    <DocumentDialog
      title={letter ? `${LETTER_NAMES[letter.kind]} of ${letter.person.name}` : "Letter"}
      printLabel="Download / Print"
      ready={letter !== undefined}
      onClose={onClose}
      actions={
        mayCancel && letter?.status === "valid" ? (
          <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={() => setCancelling(true)}>
            <Ban className="size-4" aria-hidden />
            Cancel letter
          </Button>
        ) : undefined
      }
    >
      {letter ? <LetterView letter={letter} /> : res.error ? <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the letter."}</p> : <Skeleton className="h-64 rounded-xl" />}
    </DocumentDialog>
  );
}

/** Cancel a letter: its number stays on record, marked cancelled, and a new one can be made. */
function CancelLetterDialog({ letter, onKeep, onCancelled }: { letter: Letter; onKeep: () => void; onCancelled: () => void }) {
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [cancel, cancelling] = useCancelLetterMutation();
  const { push } = useToast();

  async function submit() {
    if (reason.trim() === "") return setProblem("Write why it is cancelled");
    setProblem(null);
    try {
      await cancel({ id: letter.id, reason: reason.trim() }).unwrap();
      push("success", `${letter.number} cancelled`);
      onCancelled();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not cancel the letter. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Cancel ${letter.number}`}
      icon={Ban}
      tone="danger"
      busy={cancelling.isLoading}
      onClose={onKeep}
      footer={
        <>
          <Button variant="outline" onClick={onKeep} disabled={cancelling.isLoading}>
            Keep it
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={cancelling.isLoading}>
            Cancel the letter
          </Button>
        </>
      }
    >
      <Field id="letter-cancel-reason" label="Why is it cancelled?">
        <Textarea id="letter-cancel-reason" value={reason} maxLength={200} rows={2} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ModalError message={problem} />
    </AppModal>
  );
}
