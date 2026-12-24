import { useState } from "react";
import { Undo2, UserRoundCheck } from "lucide-react";
import { Button } from "@heroui/react";
import type { MyDay } from "../../types/attendance";
import { clock12 } from "../../utils/exams";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { AppModal } from "../ui/AppModal";

/** The time of an ISO moment, as the school's clock says it ("8:40 AM"). */
const indiaClock = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).toUpperCase();

function Tick({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
      <input type="checkbox" className="size-4 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/**
 * "I am present", asked first (2026-12-08, asked for: "galti se bhi dal sakta hai"): a tick that they are at school, and on a day of approved
 * leave a second tick that they came anyway.
 */
export function MarkPresentDialog({ day, busy, onClose, onConfirm }: { day: MyDay; busy: boolean; onClose: () => void; onConfirm: (evenOnLeave: boolean) => void }) {
  const [here, setHere] = useState(false);
  const [cameAnyway, setCameAnyway] = useState(false);
  const missing = !here ? "Tick the box to say you are at school" : day.onLeave && !cameAnyway ? "Tick the box to say you came even though you are on leave" : null;
  const { guard, message } = useGuardedSave(missing, "present-problem");
  return (
    <AppModal
      title="Mark yourself present?"
      icon={UserRoundCheck}
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" isPending={busy} onPress={guard(() => onConfirm(day.onLeave))}>
            I am present
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {day.onLeave ? (
          <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">
            You are on leave today.
          </p>
        ) : (
          <p className="text-sm text-foreground-muted">Are you sure? The time is kept for the school.</p>
        )}
        <Tick checked={here} onChange={setHere}>
          I am at school now
        </Tick>
        {day.onLeave && (
          <Tick checked={cameAnyway} onChange={setCameAnyway}>
            I came to school even though I am on leave
          </Tick>
        )}
        {message}
      </div>
    </AppModal>
  );
}

/** Taking back one's own present mark, made by mistake: within 30 minutes, with a reason and a tick (2026-12-08). */
export function UndoPresentDialog({ day, busy, onClose, onConfirm }: { day: MyDay; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);
  const missing = reason.trim().length < 3 ? "Write why (at least 3 letters)" : !sure ? "Tick the box to confirm" : null;
  const { guard, message } = useGuardedSave(missing, "undo-present-problem");
  return (
    <AppModal
      title="Take back your present?"
      icon={Undo2}
      tone="danger"
      size="sm"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" isPending={busy} onPress={guard(() => onConfirm(reason.trim()))}>
            Take back
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-foreground-muted">
          You were marked present at {day.checkedInTime ? clock12(day.checkedInTime) : ""}.
          {day.undoUntil && ` You can take it back until ${indiaClock(day.undoUntil)}.`}
        </p>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-foreground">Why?</span>
          <textarea
            className="w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
            rows={2}
            maxLength={300}
            placeholder="Pressed it at home by mistake"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Tick checked={sure} onChange={setSure}>
          I marked present by mistake
        </Tick>
        {message}
      </div>
    </AppModal>
  );
}
