import { useState } from "react";
import { Clock, Lock } from "lucide-react";
import type { ChangeTarget, LockState } from "../../types";
import type { AskedMarks } from "./NewMarks";
import { RequestChangeDialog } from "./RequestChangeDialog";

/**
 * In place of Upload again / Remove on a thing that is locked (docs/requests.md): **Request** opens "Send request to admin"; a request that waits
 * says so. A child's `marks`: the request carries the new ones. Nothing for a thing that may be changed now (`free`, `allowed`): the page shows its usual buttons then.
 */
export function LockedActions({ state, target, label, marks }: { state: LockState; target: ChangeTarget; label: string; marks?: AskedMarks }) {
  const [asking, setAsking] = useState(false);
  if (state === "free" || state === "allowed") return null;
  if (state === "asked") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning" title="Waiting for the school admin">
        <Clock className="size-3" aria-hidden />
        Request sent
      </span>
    );
  }
  return (
    <>
      {state === "declined" && <span className="text-[11px] font-semibold text-danger">Declined</span>}
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary-deep hover:bg-surface-muted"
        aria-label={`Request to change ${label}`}
        title="Locked: send a request to the school admin"
        onClick={() => setAsking(true)}
      >
        <Lock className="size-3.5" aria-hidden />
        Request
      </button>
      {asking && <RequestChangeDialog target={target} label={label} marks={marks} onClose={() => setAsking(false)} />}
    </>
  );
}
