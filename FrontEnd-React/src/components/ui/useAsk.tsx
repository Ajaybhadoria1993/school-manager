import { useState, type ReactNode } from "react";
import { CircleHelp, Trash2 } from "lucide-react";
import { ConfirmModal } from "../classes/ConfirmModal";

export interface Question {
  /** What the click is about to do, in one line. */
  say: string;
  /** The button that does it. */
  yes: string;
  /** Something is taken away: red, with the bin. */
  danger?: boolean;
}

/**
 * "Are you sure?" before a click that does its work at once (2027-01-01, the owner: one click by mistake must change nothing). `ask(question, go)`
 * runs `go` only after Yes; the window waits for it. `go` says itself what went wrong, as it did without the question.
 */
export function useAsk(): { ask: (question: Question, go: () => unknown) => void; dialog: ReactNode } {
  const [pending, setPending] = useState<(Question & { go: () => unknown }) | null>(null);
  const ask = (question: Question, go: () => unknown) => setPending({ ...question, go });
  const dialog = pending && (
    <ConfirmModal
      title="Are you sure?"
      confirmLabel={pending.yes}
      icon={pending.danger ? Trash2 : CircleHelp}
      tone={pending.danger ? "danger" : "primary"}
      onClose={() => setPending(null)}
      onConfirm={async () => {
        await pending.go();
      }}
    >
      <p>{pending.say}</p>
    </ConfirmModal>
  );
  return { ask, dialog };
}
