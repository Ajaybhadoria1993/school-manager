import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useAppSelector } from "../../../redux/hooks";
import type { OwingStudent } from "../../../types";
import { rupees } from "../../../utils/fees";
import { FULL_ACCESS_ROLES } from "../../../utils/permissions";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";

/**
 * The two warnings before a student leaves with fees due: first who owes how much, then (for the school admin only) why they are let go
 * without paying. The fees stay due.
 */
export function LeaveWarnings({ owing, confirmLabel, busy, error, onBack, onCollect, onConfirm }: { owing: OwingStudent[]; confirmLabel: string; busy: boolean; error: string | null; onBack: () => void; onCollect?: () => void; onConfirm: (reason: string) => void }) {
  const role = useAppSelector((state) => state.auth.user?.role);
  const isAdmin = !!role && FULL_ACCESS_ROLES.includes(role);
  const [sure, setSure] = useState(false);
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const total = Math.round(owing.reduce((sum, o) => sum + o.due, 0) * 100) / 100;

  if (!sure) {
    return (
      <AppModal
        title="Fees are still due"
        icon={TriangleAlert}
        tone="danger"
        onClose={onBack}
        footer={
          <>
            <Button variant="outline" onClick={onBack}>
              Back
            </Button>
            {onCollect && (
              <Button variant="outline" onClick={onCollect}>
                Collect fee
              </Button>
            )}
            {isAdmin && (
              <Button variant="danger" onClick={() => setSure(true)}>
                Continue
              </Button>
            )}
          </>
        }
      >
        {owing.length === 1 ? (
          <p className="text-base font-semibold">{`${owing[0].name} still has ${rupees(total)} of fees due.`}</p>
        ) : (
          <ul aria-label="Fees due" className="max-h-64 divide-y divide-surface-muted overflow-y-auto text-sm">
            {owing.map((o) => (
              <li key={o.studentId} className="flex items-center justify-between gap-3 py-2">
                <span className="font-semibold">{o.name}</span>
                <span className="font-bold tabular-nums text-danger">{rupees(o.due)}</span>
              </li>
            ))}
          </ul>
        )}
        {!isAdmin && <p className="text-sm text-foreground-muted">Only the school admin can let a student leave with fees due.</p>}
      </AppModal>
    );
  }

  const send = () => {
    if (reason.trim().length < 3) return setMissing(true);
    onConfirm(reason.trim());
  };
  return (
    <AppModal
      title={`Leave with ${rupees(total)} due?`}
      icon={TriangleAlert}
      tone="danger"
      busy={busy}
      onClose={onBack}
      footer={
        <>
          <Button variant="outline" onClick={onBack} disabled={busy}>
            Back
          </Button>
          <Button variant="danger" onClick={send} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm">The fees stay due and can still be collected.</p>
      <Field id="leave-why" label="Why they leave without paying" error={missing && reason.trim().length < 3 ? "Say why they leave with fees due" : undefined}>
        <Input
          id="leave-why"
          value={reason}
          maxLength={200}
          autoComplete="off"
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
        />
      </Field>
      <ModalError message={error} />
    </AppModal>
  );
}
