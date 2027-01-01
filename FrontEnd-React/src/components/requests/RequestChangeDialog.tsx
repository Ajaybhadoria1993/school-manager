import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@heroui/react";
import { useCreateRequestMutation } from "../../redux/api/requestsApi";
import type { ChangeTarget } from "../../types";
import { newMarksProblem, savedEntry, sendOf } from "../../utils/examMarks";
import { getApiError } from "../../utils/apiErrors";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { AppModal, CancelButton } from "../ui/AppModal";
import { useToast } from "../ui/toast-context";
import { NewMarks, type AskedMarks } from "./NewMarks";

/**
 * "Send request to admin" (docs/requests.md): why the thing given must be changed. Once accepted, it can be changed once. For a child's `marks` the new marks are
 * written here too: they are saved as the admin accepts.
 */
export function RequestChangeDialog({ target, label, marks, onClose }: { target: ChangeTarget; label: string; marks?: AskedMarks; onClose: () => void }) {
  const [create, { isLoading }] = useCreateRequestMutation();
  const { push } = useToast();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [entry, setEntry] = useState(() => (marks ? savedEntry(marks.student, marks.lines) : null));
  const marksProblem = marks && entry ? newMarksProblem(marks.student, entry, marks.lines, marks.outOf) : null;
  const { guard, message } = useGuardedSave(marksProblem ?? (reason.trim().length < 3 ? "Write why you need the change (at least 3 letters)" : null), "request-problem");

  async function send() {
    setProblem(null);
    try {
      const sent = marks && entry ? sendOf(marks.student, entry, marks.lines) : null;
      await create({ ...target, reason: reason.trim(), ...(sent ? { newMarks: { marks: sent.marks, absent: sent.absent, ...(sent.grade !== undefined ? { grade: sent.grade } : {}), ...(sent.parts ? { parts: sent.parts } : {}) } } : {}) }).unwrap();
      push("success", "Request sent to the school admin");
      onClose();
    } catch (err) {
      const e = getApiError(err);
      const first = Array.isArray(e?.details) ? (e.details[0] as { message?: unknown } | undefined) : undefined;
      setProblem((typeof first?.message === "string" ? first.message : null) ?? e?.message ?? "The request could not be sent. Please try again.");
    }
  }

  return (
    <AppModal
      title="Send request to admin"
      icon={Send}
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={isLoading} />
          <Button variant="primary" isPending={isLoading} onPress={guard(() => void send())}>
            Send request
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        <span className="font-semibold text-foreground">{label}</span> {marks ? " are locked. When the school admin accepts, the new marks are saved." : " is locked. If the school admin accepts, you can change it once."}
      </p>
      {marks && entry && <NewMarks of={marks} entry={entry} onChange={setEntry} />}
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-foreground">Reason</span>
        <textarea
          aria-label="Reason"
          className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
          rows={3}
          maxLength={300}
          placeholder={marks ? "Entered 40 in place of 45" : "Uploaded the wrong page"}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {message}
      {problem && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {problem}
        </p>
      )}
    </AppModal>
  );
}
