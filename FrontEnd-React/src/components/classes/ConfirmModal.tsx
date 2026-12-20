import { useState, type ReactNode } from "react";
import { Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@heroui/react";
import { AppModal, ModalError } from "../ui/AppModal";
import { useSave } from "./useSave";

/**
 * "Are you sure?" for something that is hard to undo. `onConfirm` does the request; if it fails the reason is shown here. Red and a bin
 * by default (a deletion); `tone="primary"` and an `icon` of its own for a change that is not a deletion. With `tick`, a box with those words
 * must be ticked before the button works, so a click by mistake does nothing.
 */
export function ConfirmModal({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  icon = Trash2,
  tone = "danger",
  tick,
  disabled = false,
  children,
}: {
  tick?: string;
  /** Something asked in the body is not filled in yet. */
  disabled?: boolean;
  title: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
  icon?: LucideIcon;
  tone?: "primary" | "danger";
  children: ReactNode;
}) {
  const { busy, error, run } = useSave(onClose);
  const [ticked, setTicked] = useState(false);

  return (
    <AppModal
      title={title}
      icon={icon}
      tone={tone}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onPress={onClose} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} isPending={busy} isDisabled={disabled || (tick !== undefined && !ticked)} onPress={() => run(onConfirm)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-foreground-muted">{children}</div>
      {tick !== undefined && (
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
          <input type="checkbox" className="size-4 accent-primary" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
          {tick}
        </label>
      )}
      <ModalError message={error?.message ?? null} />
    </AppModal>
  );
}
