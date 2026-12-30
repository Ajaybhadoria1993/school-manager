import { useId, useState } from "react";
import { CircleAlert, Users } from "lucide-react";
import type { PromotionEntry, PromotionOutcome } from "../../../types";
import { plural } from "../../../utils/academics";
import { namesPreview } from "../../../utils/students";
import type { OddMove } from "../../../utils/promotion";
import { ConfirmModal } from "../../classes/ConfirmModal";

/** What one press would do with a whole class, and why it is asked about first. */
export interface AllAsked {
  className: string;
  entries: PromotionEntry[];
  outcome: PromotionOutcome;
  /** The class they are sent to. */
  to: { classId: string; className: string } | null;
  odd: OddMove | null;
  /** Of `entries`: those somebody has decided something of their own about (Stay, Leave, Pending, or a class of their own). */
  marked: PromotionEntry[];
}

const WHAT: Record<Exclude<PromotionOutcome, "promote">, { title: (name: string) => string; label: string }> = {
  retain: { title: (name) => `Keep all of ${name} in the same class?`, label: "Mark them Stay" },
  pending: { title: (name) => `Mark all of ${name} as result pending?`, label: "Mark them Pending" },
  leave: { title: (name) => `Mark all of ${name} as leaving?`, label: "Mark them Leave" },
};

/**
 * Asked before a press on a whole class does something that is easily regretted: it sends them to the same class, a lower one or past
 * others (`odd`), or it would change students who are marked differently. Those keep what they have unless the person says all.
 */
export function AllDialog({ asked, onDo, onClose }: { asked: AllAsked; onDo: (entries: PromotionEntry[]) => void; onClose: () => void }) {
  const { className, entries, outcome, to, odd, marked } = asked;
  const name = useId();
  // With nobody left to change, there is nothing to keep.
  const others = entries.filter((e) => !marked.includes(e));
  const asks = marked.length > 0 && others.length > 0;
  const [all, setAll] = useState(!asks);
  const changing = all ? entries : others;
  const who = plural(changing.length, "student");
  const goes = to?.className ?? "";

  const title = odd?.why === "same" ? WHAT.retain.title(className) : odd?.why === "lower" ? `Send ${className} down to ${goes}?` : odd?.why === "skips" ? `Skip ${odd.skipped.join(", ")}?` : outcome === "promote" ? `Send all of ${className} to ${goes}?` : WHAT[outcome].title(className);
  const label = odd?.why === "same" ? WHAT.retain.label : odd?.why === "lower" ? "Send them down" : outcome === "promote" ? `Send them to ${goes}` : WHAT[outcome].label;

  return (
    <ConfirmModal title={title} confirmLabel={label} icon={odd ? CircleAlert : Users} tone={odd?.why === "lower" ? "danger" : "primary"} onClose={onClose} onConfirm={async () => onDo(changing)}>
      {odd && (
        <p>
          {odd.why === "same"
            ? `${who} will be marked Stay instead of being promoted.`
            : odd.why === "skips"
              ? `${who} from ${className} would go straight to ${goes}, without studying in ${odd.skipped.join(", ")}.`
              : `${goes} is below ${className}, so ${who} would move down a class.`}
        </p>
      )}
      {marked.length > 0 && (
        <p>
          <strong className="text-foreground">{plural(marked.length, "student")}</strong> in {className} {marked.length === 1 ? "is" : "are"} marked differently: {namesPreview(marked.map((e) => e.name))}.
        </p>
      )}
      {asks && (
        <div role="radiogroup" aria-label="Who is changed" className="space-y-2 pt-1 text-foreground">
          {[
            { value: false, label: `Leave ${marked.length === 1 ? "this student" : `these ${marked.length}`} as they are and change the other ${others.length}` },
            { value: true, label: `Change all ${entries.length}` },
          ].map((o) => (
            <label key={String(o.value)} className="flex cursor-pointer items-center gap-2.5 font-semibold">
              <input type="radio" data-not-typed name={name} className="size-4 accent-primary" checked={all === o.value} onChange={() => setAll(o.value)} />
              {o.label}
            </label>
          ))}
        </div>
      )}
    </ConfirmModal>
  );
}
