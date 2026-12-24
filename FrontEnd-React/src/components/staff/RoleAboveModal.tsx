import { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "@heroui/react";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { AppModal } from "../ui/AppModal";
import { Textarea } from "../ui/Input";

/**
 * The main admin is adding a post above their own (2026-12-20): asked first. **Only add** does just that; **Add and change my role** also sends
 * the request for their own role to EduCentrex, with a reason. With a request already waiting only the adding is offered.
 */
export function RoleAboveModal({
  adminPost,
  role,
  waiting,
  onAdd,
  onClose,
  editing = false,
}: {
  /** On Change staff: the person is saved, not added. */
  editing?: boolean;
  adminPost: string;
  /** The label of the post being added. */
  role: string;
  /** A request of theirs is already waiting. */
  waiting: boolean;
  /** `reason` given: also send the request for this role. */
  onAdd: (reason?: string) => void;
  onClose: () => void;
}) {
  const [changing, setChanging] = useState(false);
  const [reason, setReason] = useState("");
  const { guard, message } = useGuardedSave(reason.trim().length < 3 ? "Write the reason (at least 3 letters)" : null, "role-above-problem");
  const verb = editing ? "Save" : "Add";
  const a = /^[AEIOU]/.test(role) ? "an" : "a";
  return (
    <AppModal
      title={`${role} is above your role`}
      icon={ShieldAlert}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          {changing ? (
            <Button variant="primary" onPress={guard(() => onAdd(reason.trim()))}>
              {verb} and send request
            </Button>
          ) : (
            <>
              {!waiting && (
                <Button variant="secondary" onPress={() => setChanging(true)}>
                  {verb} and change my role
                </Button>
              )}
              <Button variant="primary" onPress={() => onAdd()}>
                Only {verb.toLowerCase()}
              </Button>
            </>
          )}
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {editing ? `You are the ${adminPost}. You are making them ${a} ${role}. Are you sure?` : `You are the ${adminPost}. You are adding ${a} ${role}. Are you sure?`}
      </p>
      {changing && (
        <>
          <p className="text-sm text-foreground-muted">Your role changes to {role} after EduCentrex approves it.</p>
          <label className="block space-y-1.5 text-sm font-semibold text-foreground">
            Reason
            <Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {message}
        </>
      )}
    </AppModal>
  );
}
