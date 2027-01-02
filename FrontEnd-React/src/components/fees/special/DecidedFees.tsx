import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import type { SpecialFeesState, SpecialFeesStudent } from "../../../types";
import { plural } from "../../../utils/academics";
import { dayInIndia } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { findSpecial, ownThings, SEARCH_FROM } from "../../../utils/specialFees";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import type { Ask } from "./AskFirst";
import { SpecialFeeRow } from "./SpecialFeeRow";

/** With more students than this the list starts folded. */
const OPEN_UP_TO = 10;
const SAID: Record<Exclude<SpecialFeesState, "waiting">, { tone: "success" | "neutral" | "info"; text: string }> = {
  kept: { tone: "success", text: "Kept" },
  stopped: { tone: "neutral", text: "Class fees" },
  changed: { tone: "info", text: "Changed by hand" },
};

/** What was decided this session, by whom, with the way back: a decision made by mistake is put right here. */
export function DecidedFees({ items, year, busy, left, ask }: { items: SpecialFeesStudent[]; year: string; busy: boolean; left: Record<string, string>; ask: (ask: Ask) => void }) {
  const [opened, setOpened] = useState<boolean | null>(null);
  const [search, setSearch] = useState("");
  if (items.length === 0) return null;
  const open = opened ?? items.length <= OPEN_UP_TO;
  const shown = items.length > SEARCH_FROM ? findSpecial(items, search) : items;

  return (
    <section aria-label={`Decided for ${year}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpened(!open)}
        className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 bg-background px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary/20"
      >
        <span className="text-section-heading">Decided for {year}</span>
        <span className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</span>
        <ChevronDown className={cn("ml-auto size-4 text-foreground-muted transition-transform", !open && "-rotate-90")} aria-hidden />
      </button>
      {open && items.length > SEARCH_FROM && (
        <div className="border-t border-border px-4 py-3">
          <div className="sm:w-72">
            <Input aria-label="Search decided students" icon={Search} placeholder="Search name, class or reason" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      )}
      {open && shown.length === 0 && <p className="border-t border-border px-4 py-6 text-center text-sm text-foreground-muted">No student matches.</p>}
      {open && shown.length > 0 && (
        <ul className="divide-y divide-surface-muted border-t border-border">
          {shown.map((x) => {
            if (x.state === "waiting" || x.state === "running") return null;
            const { tone, text } = SAID[x.state];
            return (
              <SpecialFeeRow
                key={x.studentId}
                x={x}
                problem={left[x.studentId]}
                said={
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-foreground-muted">
                    <Badge tone={tone}>{text}</Badge>
                    {[x.by, x.at && dayInIndia(x.at)].filter(Boolean).join(", ")}
                  </span>
                }
              >
                {x.state === "kept" && ownThings(x).length > 0 && (
                  <Button size="sm" variant="outline" aria-label={`${x.name}: Use class fees`} disabled={busy} onClick={() => ask({ what: "stop", students: [x], was: "kept" })}>
                    Use class fees
                  </Button>
                )}
                {x.state === "stopped" && (
                  <Button size="sm" variant="outline" aria-label={`${x.name}: Bring back`} disabled={busy} onClick={() => ask({ what: "back", students: [x], was: "stopped" })}>
                    Bring back
                  </Button>
                )}
              </SpecialFeeRow>
            );
          })}
        </ul>
      )}
    </section>
  );
}
