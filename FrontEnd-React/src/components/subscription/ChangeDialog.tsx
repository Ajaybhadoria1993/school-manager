import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { getApiError } from "../../utils/apiErrors";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

/**
 * A change that must not happen by a slip (the super admin's money settings): the boxes first, then "are you sure?" with what is there now and
 * what it will be, and only "Yes, change" saves. Nothing is saved by typing, by Enter or by closing the window.
 */
export function ChangeDialog({
  title,
  icon,
  question,
  size = "sm",
  changed,
  check,
  now,
  next,
  note,
  save,
  done,
  onClose,
  children,
}: {
  title: string;
  icon: LucideIcon;
  /** "Change the price?" */
  question: string;
  size?: "sm" | "md";
  /** Whether the boxes differ from what is saved: with nothing to change there is nothing to ask. */
  changed: boolean;
  /** What is wrong in the boxes; the question is asked only when nothing is. */
  check: () => string[];
  now: ReactNode;
  next: ReactNode;
  /** What the change does, in one line. */
  note: string;
  save: () => Promise<unknown>;
  /** Said once it is saved. */
  done: string;
  onClose: () => void;
  /** The boxes. */
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const { push } = useToast();

  const ask = () => {
    const found = check();
    setProblems(found);
    if (found.length === 0) setAsking(true);
  };

  const confirm = () => {
    setBusy(true);
    setProblems([]);
    void save().then(
      () => {
        push("success", done);
        onClose();
      },
      (err) => {
        const error = getApiError(err);
        const details = (error?.details ?? []) as { message: string }[];
        setProblems(details.length > 0 ? [...new Set(details.map((d) => d.message))] : [error?.message ?? "Could not save it."]);
        setBusy(false);
      }
    );
  };

  return (
    <AppModal
      title={title}
      icon={icon}
      size={size}
      busy={busy}
      onClose={onClose}
      footer={
        asking ? (
          <>
            <Button
              key="back"
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setProblems([]);
              }}
            >
              Back
            </Button>
            <Button key="yes" type="button" onClick={confirm} loading={busy}>
              Yes, change
            </Button>
          </>
        ) : (
          <>
            <Button key="cancel" type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button key="continue" type="button" onClick={ask} disabled={!changed}>
              Continue
            </Button>
          </>
        )
      }
    >
      {asking ? (
        <>
          <p className="text-base font-semibold text-foreground">{question}</p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border border-border p-3">
              <p className="mb-1 text-xs font-semibold uppercase text-foreground-muted">Now</p>
              <div className="text-foreground">{now}</div>
            </div>
            <div className="rounded-lg border border-primary/40 bg-primary/5 p-3">
              <p className="mb-1 text-xs font-semibold uppercase text-foreground-muted">New</p>
              <div className="font-semibold text-foreground">{next}</div>
            </div>
          </div>
          <p className="text-sm text-foreground-muted">{note}</p>
        </>
      ) : (
        children
      )}
      {problems.map((message) => (
        <ModalError key={message} message={message} />
      ))}
    </AppModal>
  );
}
