import { useState, type ReactNode } from "react";
import { Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { useGuardedSave } from "../../hooks/useGuardedSave";
import { useSave } from "./useSave";

/**
 * "Are you sure?" for something that is hard to undo. `onConfirm` does the request; if it fails the reason is shown here. Red and a bin
 * by default (a deletion); `tone="primary"` and an `icon` of its own for a change that is not a deletion. With `tick`, a box with those words
 * must be ticked before the button works, so a click by mistake does nothing.
 */
export function ConfirmModal({
  title,
  confirmLabel,
  closeLabel,
  onConfirm,
  onClose,
  icon = Trash2,
  tone = "danger",
  tick,
  problem = null,
  waiting = false,
  children,
}: {
  tick?: string;
  /** What is not filled in yet in the body: the button is not switched off for it (2026-12-24); pressing it says this, brings it into view and shakes it. */
  problem?: string | null;
  /** What the question needs is still being read: the button waits for it. */
  waiting?: boolean;
  title: string;
  confirmLabel: string;
  /** The button that changes nothing, where "Cancel" could be taken for the action itself ("Keep the list" beside "Cancel the list"). */
  closeLabel?: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
  icon?: LucideIcon;
  tone?: "primary" | "danger";
  children: ReactNode;
}) {
  const { busy, error, run } = useSave(onClose);
  const [ticked, setTicked] = useState(false);
  const { guard, message } = useGuardedSave(problem, "confirm-problem");

  return (
    <AppModal
      title={title}
      icon={icon}
      tone={tone}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <CancelButton look="secondary" onClose={onClose} disabled={busy}>
            {closeLabel}
          </CancelButton>
          <Button variant={tone === "danger" ? "danger" : "primary"} isPending={busy || waiting} isDisabled={tick !== undefined && !ticked} onPress={guard(() => void run(onConfirm))}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-foreground-muted">{children}</div>
      {tick !== undefined && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
          <input type="checkbox" data-not-typed className="size-4 accent-primary" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
          {tick}
        </label>
      )}
      {message}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
