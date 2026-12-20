import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { Button as ModalButton } from "@heroui/react";
import { DESIGNATIONS } from "../../constants/schoolOptions";
import { useAskRoleChangeMutation, useCancelRoleChangeMutation, useGetMyRoleChangeQuery } from "../../redux/api/roleChangeApi";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

/**
 * The school admin's own role (2026-12-20): read here, never edited. **Change role** asks for the new one and why, and sends the request to
 * EduCentrex; it changes when they approve. A waiting request can be taken back; a rejected one says why.
 */
export function RoleChangeBlock() {
  const res = useGetMyRoleChangeQuery();
  const [cancel, { isLoading: cancelling }] = useCancelRoleChangeMutation();
  const { push } = useToast();
  const [asking, setAsking] = useState(false);
  const mine = res.data?.data;
  const request = mine?.request;

  async function takeBack() {
    try {
      await cancel().unwrap();
      push("success", "The request is taken back");
    } catch (err) {
      push("error", getApiError(err)?.message ?? "Could not take it back. Please try again.");
    }
  }

  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium text-foreground">Your role in the school</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-foreground">{mine ? (mine.current ?? "-") : ""}</span>
        {mine && request?.status !== "pending" && (
          <Button type="button" variant="outline" size="sm" onClick={() => setAsking(true)}>
            Change role
          </Button>
        )}
      </div>
      {request?.status === "pending" && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
          <span>Change to {request.to} is waiting for EduCentrex.</span>
          <Button type="button" variant="outline" size="sm" loading={cancelling} onClick={takeBack}>
            Cancel request
          </Button>
        </div>
      )}
      {request?.status === "rejected" && <p className="text-xs text-danger">Not approved: {request.note}</p>}
      {asking && <AskModal current={mine?.current ?? null} onClose={() => setAsking(false)} />}
    </div>
  );
}

function AskModal({ current, onClose }: { current: string | null; onClose: () => void }) {
  const [ask, { isLoading }] = useAskRoleChangeMutation();
  const { push } = useToast();
  const [role, setRole] = useState("");
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    try {
      await ask({ role, reason: reason.trim() }).unwrap();
      push("success", "Your request is sent to EduCentrex");
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not send. Please try again.");
    }
  }

  return (
    <AppModal
      title="Change your role"
      icon={BadgeCheck}
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <ModalButton variant="secondary" onPress={onClose} isDisabled={isLoading}>
            Cancel
          </ModalButton>
          <ModalButton variant="primary" isPending={isLoading} isDisabled={!role || reason.trim().length < 3 || !sure} onPress={send}>
            Send request
          </ModalButton>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">Are you sure? The request goes to EduCentrex, and your role changes when they approve it.</p>
      <div className="space-y-1.5">
        <span id="new-role-label" className="block text-sm font-semibold text-foreground">
          New role
        </span>
        <Select id="new-role" value={role} options={DESIGNATIONS.filter((d) => d !== current)} placeholder="Choose role" onChange={setRole} />
      </div>
      <label className="block space-y-1.5 text-sm font-semibold text-foreground">
        Reason
        <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
        <input type="checkbox" className="size-4 accent-primary" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        Yes, send this request
      </label>
      <ModalError message={error} />
    </AppModal>
  );
}
