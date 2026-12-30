import { useState } from "react";
import { Search } from "lucide-react";
import type { SpecialFeesStudent } from "../../../types";
import { plural } from "../../../utils/academics";
import { getApiError } from "../../../utils/apiErrors";
import { findSpecial, SEARCH_FROM } from "../../../utils/specialFees";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { useToast } from "../../ui/toast-context";
import type { Ask } from "./AskFirst";
import { SpecialFeeRow } from "./SpecialFeeRow";
import type { Decide } from "./useDecide";

/**
 * The students whose special fees wait for an answer: one by one, those ticked, or everyone shown (a search for "sibling", and all of them at
 * once). Keep for one student is one press; anything for several, and going back to the class fees, is asked about first.
 */
export function WaitingFees({ items, busy, left, decide, ask }: { items: SpecialFeesStudent[]; busy: boolean; left: Record<string, string>; decide: Decide; ask: (ask: Ask) => void }) {
  const { push } = useToast();
  const [search, setSearch] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const shown = findSpecial(items, search);
  // One who was decided meanwhile, or is not shown, is not sent.
  const chosen = shown.filter((x) => ticked.has(x.studentId));
  const allTicked = shown.length > 0 && chosen.length === shown.length;

  const tick = (list: SpecialFeesStudent[], on: boolean) =>
    setTicked((now) => {
      const next = new Set(now);
      for (const { studentId } of list) if (on) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  const about = (what: "keep" | "stop", students: SpecialFeesStudent[]) => ask({ what, students, was: "waiting" });
  const keepOne = (x: SpecialFeesStudent) => decide([x.studentId], true).catch((err) => push("error", getApiError(err)?.message ?? "Could not save. Please try again."));

  return (
    <section aria-label="Waiting for your OK" className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-background px-4 py-3">
        <h2 className="text-section-heading">Waiting for your OK</h2>
        <p className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</p>
        {items.length > SEARCH_FROM && (
          <div className="w-full sm:w-72">
            <Input aria-label="Search students" icon={Search} placeholder="Search name, class or reason" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        )}
        {shown.length > 1 && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy} onClick={() => about("keep", chosen.length > 0 ? chosen : shown)}>
              {chosen.length > 0 ? `Keep for ${chosen.length} ticked` : `Keep for all ${shown.length}`}
            </Button>
            {chosen.length > 0 && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => about("stop", chosen)}>
                Use class fees for {chosen.length}
              </Button>
            )}
          </div>
        )}
      </div>
      {shown.length > 1 && (
        <label className="flex cursor-pointer items-center gap-4 border-b border-surface-muted px-4 py-2 text-xs font-semibold text-foreground-muted">
          <input type="checkbox" className="size-4 accent-primary" checked={allTicked} onChange={(e) => tick(shown, e.target.checked)} />
          Tick all {shown.length === items.length ? "" : `${shown.length} shown`}
        </label>
      )}
      {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-foreground-muted">No student matches.</p>}
      <ul className="divide-y divide-surface-muted">
        {shown.map((x) => (
          <SpecialFeeRow
            key={x.studentId}
            x={x}
            problem={left[x.studentId]}
            before={shown.length > 1 && <input type="checkbox" className="size-4 shrink-0 accent-primary" aria-label={`Tick ${x.name}`} checked={ticked.has(x.studentId)} onChange={(e) => tick([x], e.target.checked)} />}
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" aria-label={`${x.name}: Keep`} disabled={busy} onClick={() => void keepOne(x)}>
                Keep
              </Button>
              <Button size="sm" variant="outline" aria-label={`${x.name}: Use class fees`} disabled={busy} onClick={() => about("stop", [x])}>
                Use class fees
              </Button>
            </div>
          </SpecialFeeRow>
        ))}
      </ul>
    </section>
  );
}
