import type { PendingResult } from "../../../types";
import { plural } from "../../../utils/academics";
import { heldWords } from "../../../utils/promotion";

/** Those of a class who do not go along with the others, each with why. A tick takes them along all the same. */
export function HeldBox({ held, taken, onTake }: { held: PendingResult[]; taken: boolean; onTake: (taken: boolean) => void }) {
  if (held.length === 0) return null;
  return (
    <div className="space-y-2 rounded-xl bg-warning-soft/60 px-4 py-3 text-sm text-foreground">
      <p className="font-semibold">{plural(held.length, "student")} held back:</p>
      <ul aria-label="Held back" className="max-h-40 space-y-1 overflow-y-auto">
        {held.map((x) => (
          <li key={x.studentId}>
            {x.name}: {heldWords(x)}
          </li>
        ))}
      </ul>
      <label className="flex cursor-pointer items-center gap-2.5 font-semibold">
        <input type="checkbox" data-not-typed className="size-4 accent-primary" checked={taken} onChange={(e) => onTake(e.target.checked)} />
        Include {held.length === 1 ? "this student" : "them"} too
      </label>
    </div>
  );
}
