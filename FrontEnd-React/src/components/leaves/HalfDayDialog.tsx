import { useState } from "react";
import { Clock4 } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import { useTakeMyHalfDayMutation, useTakeStaffHalfDayMutation } from "../../redux/api/attendanceApi";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";

/**
 * A half day said from one's own login (2026-12-18): why, and a tick that the management team has been told. The day is Half day from that
 * moment and the person is logged out, so it is taken after marking present. `onSaved` is told the time they left ("11:05").
 */
export function HalfDayDialog({ who, onClose, onSaved }: { who: "teacher" | "staff"; onClose: () => void; onSaved: (leftAt: string | null) => void }) {
  const [takeTeacher, teacherState] = useTakeMyHalfDayMutation();
  const [takeStaff, staffState] = useTakeStaffHalfDayMutation();
  const busy = teacherState.isLoading || staffState.isLoading;
  const [reason, setReason] = useState("");
  const [told, setTold] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noReason = reason.trim() === "";

  async function send() {
    setTried(true);
    if (noReason || !told) return;
    setError(null);
    try {
      const saved = await (who === "staff" ? takeStaff : takeTeacher)({ reason: reason.trim(), told: true }).unwrap();
      onSaved(saved.data.checkedOutTime ?? null);
    } catch (err) {
      setError(getApiError(err)?.message ?? "Please try again.");
    }
  }

  return (
    <AppModal
      title="Half day today"
      icon={Clock4}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <HeroButton variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </HeroButton>
          <HeroButton variant="primary" isPending={busy} onPress={() => void send()}>
            Submit
          </HeroButton>
        </>
      }
    >
      <Field id="half-day-reason" label="Reason" error={tried && noReason ? "Write why you are taking a half day" : undefined}>
        <Input id="half-day-reason" value={reason} maxLength={300} aria-invalid={tried && noReason ? true : undefined} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="space-y-1">
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={told} onChange={(e) => setTold(e.target.checked)} />
          I have told the management team
        </label>
        {tried && !told && <p className="text-xs font-semibold text-danger">Tick that you have told the management team</p>}
      </div>
      <ModalError message={error} />
    </AppModal>
  );
}
