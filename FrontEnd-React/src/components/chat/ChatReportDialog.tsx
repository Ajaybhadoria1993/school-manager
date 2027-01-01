import { useState } from "react";
import { Flag } from "lucide-react";
import { useReportChatMutation } from "../../redux/api/chatApi";
import type { ChatMessage, ChatPerson } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { REPORT_NOTE_MAX, REPORT_REASONS } from "../../utils/chat";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { Field } from "../ui/Field";
import { Textarea } from "../ui/Input";
import { useToast } from "../ui/toast-context";

/** Tells the school about one message, or (no `message`) about the person who writes. */
export function ChatReportDialog({ person, message, onClose }: { person: ChatPerson; message: ChatMessage | null; onClose: () => void }) {
  const [report, { isLoading }] = useReportChatMutation();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const toast = useToast();

  async function send() {
    if (!reason) return setProblem("Choose a reason.");
    try {
      await report({ userId: person.userId, reason, note: note.trim(), ...(message && { messageId: message.id }) }).unwrap();
      toast.push("success", "Your report is sent.");
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not send. Please try again.");
    }
  }

  return (
    <AppModal
      title={message ? "Report this message" : `Report ${person.name}`}
      icon={Flag}
      busy={isLoading}
      onClose={onClose}
      footer={
        <div className="flex w-full justify-end gap-2">
          <CancelButton onClose={onClose} disabled={isLoading} />
          <Button onClick={() => void send()} loading={isLoading}>
            Send report
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {message && <blockquote className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-sm text-foreground">{message.text}</blockquote>}
        <p className="text-sm text-foreground-secondary">
          {/* Nobody can block the ones who run the school; a report about one of them goes past the school too. */}
          {person.canBlock ? "The admin and the principal will see it." : "The EduCentrex team will see it, and the others who run the school."} {person.name} is not told.
        </p>
        <Field id="chat-report-reason" label="What is wrong?">
          <ChipPicker label="What is wrong?" small value={reason} options={REPORT_REASONS} onChange={setReason} />
        </Field>
        <Field id="chat-report-note" label="Anything to add" optional>
          <Textarea id="chat-report-note" rows={3} maxLength={REPORT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
