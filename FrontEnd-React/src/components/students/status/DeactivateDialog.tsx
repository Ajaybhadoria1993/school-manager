import { useState } from "react";
import { UserX } from "lucide-react";
import { useLeaveFlow } from "../../../hooks/useLeaveFlow";
import { useLeavingFees } from "../../../hooks/useLeavingFees";
import { useCan } from "../../../hooks/useCan";
import { useDeactivateStudentsMutation } from "../../../redux/api/studentsApi";
import { namesPreview } from "../../../utils/students";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import { CollectLeavingFee } from "./CollectLeavingFee";
import { LeaveWarnings } from "./LeaveWarnings";
import { LeavingFees } from "./LeavingFees";

/** The longest reason the server keeps (MAX_STATUS_REASON). */
const MAX_REASON = 200;

/**
 * "Make inactive?" for one student or many: a student who left the school (or was admitted by mistake) goes out of the list, the seats and
 * the Excel, and nothing is deleted. The person may say why (kept with who did it and when). For one student the window shows their fees
 * (the months studied, the final fee, what is due); while fees are due it warns twice, and only the school admin may go on.
 */
export function DeactivateDialog({
  students,
  onClose,
  onDone,
}: {
  students: { id: string; name: string; admissionNumber: string }[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const [reason, setReason] = useState("");
  const [collecting, setCollecting] = useState(false);
  const [deactivate] = useDeactivateStudentsMutation();
  const { push } = useToast();
  const mayCollect = useCan()("fees.collect");
  const one = students.length === 1 ? students[0] : null;
  const fees = useLeavingFees(one?.id ?? null);
  const flow = useLeaveFlow({
    send: async (about) => {
      const res = await deactivate({ ids: students.map((s) => s.id), ...(reason.trim() ? { reason: reason.trim() } : {}), ...about }).unwrap();
      push("success", res.message ?? "Made inactive");
      onDone?.();
    },
    onSent: onClose,
  });
  const collect = one && mayCollect && fees.currentDue > 0 ? () => setCollecting(true) : undefined;

  const submit = () => {
    const about = fees.body();
    if (!about) return;
    flow.start(about, one && fees.due > 0 ? [{ studentId: one.id, name: one.name, due: fees.due }] : []);
  };

  if (one && collecting) return <CollectLeavingFee studentId={one.id} amount={fees.currentDue} onDone={() => setCollecting(false)} />;
  if (flow.warning) {
    return (
      <LeaveWarnings
        owing={flow.warning.owing}
        confirmLabel="Yes, make inactive"
        busy={flow.busy}
        error={flow.error}
        onBack={flow.back}
        onCollect={
          collect &&
          (() => {
            flow.back();
            collect();
          })
        }
        onConfirm={flow.confirm}
      />
    );
  }
  return (
    <AppModal
      title={one ? `Make ${one.name} inactive?` : `Make ${students.length} students inactive?`}
      icon={UserX}
      busy={flow.busy}
      size={fees.fees ? "lg" : "md"}
      wide={!!fees.fees}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={flow.busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={flow.busy} disabled={fees.loading}>
            Make inactive
          </Button>
        </>
      }
    >
      <div className="space-y-1 text-sm text-foreground-muted">
        <p>{one ? `${one.name} (${one.admissionNumber})` : namesPreview(students.map((s) => s.name))}</p>
        <p>Nothing is deleted: the record is kept, and the Inactive tab of Students makes them active again.</p>
      </div>
      {one && <LeavingFees name={one.name} state={fees} onCollect={collect} />}
      <Field id="inactive-reason" label="Why" optional>
        <Input id="inactive-reason" value={reason} maxLength={MAX_REASON} placeholder="For example: left the school, transferred, admitted by mistake" onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ModalError message={flow.error} />
    </AppModal>
  );
}
