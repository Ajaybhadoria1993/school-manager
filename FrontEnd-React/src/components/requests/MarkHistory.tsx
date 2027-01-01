import { useState } from "react";
import { History } from "lucide-react";
import { Button as HeroButton } from "@heroui/react";
import type { MarkLogLine } from "../../types";
import { diaryStamp } from "../../utils/diaryEdits";
import { changedText, historyWords, timesChanged } from "../../utils/markHistory";
import { AppModal } from "../ui/AppModal";

/**
 * The record of a child's marks (2026-12-29, the owner: "record rahe ki kitni baar change kiya hai aur kab, date with time"): **Changed 2 times** under the
 * child's name, and on a click every change with what it was, what it became, who and when. Nothing while the marks were never changed.
 */
export function MarkHistory({ name, history }: { name: string; history?: MarkLogLine[] }) {
  const [open, setOpen] = useState(false);
  const times = timesChanged(history);
  if (times === 0) return null;
  return (
    <>
      <button
        type="button"
        className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-primary-deep underline underline-offset-4"
        aria-label={`${changedText(times)}: marks of ${name}`}
        onClick={() => setOpen(true)}
      >
        <History className="size-3.5" aria-hidden />
        {changedText(times)}
      </button>
      {open && (
        <AppModal
          title={`Marks of ${name}`}
          icon={History}
          onClose={() => setOpen(false)}
          footer={
            <HeroButton variant="primary" onPress={() => setOpen(false)}>
              Close
            </HeroButton>
          }
        >
          <ol aria-label="Changes" className="divide-y divide-border rounded-xl border border-border">
            {history!.map((h, i) => (
              <li key={i} className="px-3 py-2">
                <p className="text-sm font-semibold text-foreground">{historyWords(h)}</p>
                <p className="text-xs text-foreground-muted">{`${diaryStamp(h.at)} by ${h.by}${h.acceptedBy ? `, accepted by ${h.acceptedBy}` : ""}`}</p>
              </li>
            ))}
          </ol>
        </AppModal>
      )}
    </>
  );
}
