import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@heroui/react";
import { useCreateRequestMutation } from "../../redux/api/requestsApi";
import type { ChangeTarget } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { AppModal } from "../ui/AppModal";
import { useToast } from "../ui/toast-context";

/** "Send request to admin" (docs/requests.md): why the thing given must be changed. Once accepted, it can be changed once. */
export function RequestChangeDialog({ target, label, onClose }: { target: ChangeTarget; label: string; onClose: () => void }) {
  const [create, { isLoading }] = useCreateRequestMutation();
  const { push } = useToast();
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const { guard, message } = useGuardedSave(reason.trim().length < 3 ? "Write why you need the change (at least 3 letters)" : null, "request-problem");

  async function send() {
    setProblem(null);
    try {
      await create({ ...target, reason: reason.trim() }).unwrap();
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
          <Button variant="secondary" onPress={onClose} isDisabled={isLoading}>
            Cancel
          </Button>
          <Button variant="primary" isPending={isLoading} onPress={guard(() => void send())}>
            Send request
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        <span className="font-semibold text-foreground">{label}</span> is locked. If the school admin accepts, you can change it once.
      </p>
      <label className="block space-y-1.5">
        <span className="text-sm font-semibold text-foreground">Reason</span>
        <textarea
          aria-label="Reason"
          className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
          rows={3}
          maxLength={300}
          placeholder="Uploaded the wrong page"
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
