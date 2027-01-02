import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { Link } from "react-router";
import { useAppSelector } from "../../../redux/hooks";
import type { SpecialFeesStudent } from "../../../types";
import { plural } from "../../../utils/academics";
import { canOnSchool } from "../../../utils/permissions";
import { findSpecial, SEARCH_FROM } from "../../../utils/specialFees";
import { Button } from "../../ui/Button";
import { Input } from "../../ui/Input";
import { SpecialFeeRow } from "./SpecialFeeRow";

/** With more students than this the rest come with Show all. */
const FIRST = 25;

/**
 * Everyone whose special fees were given in this session (2027-01-02, the owner: "jis ki is saal chal rahi hai unko dikhao jisse samajh aa jaye"): what
 * is their own and what they pay beside the class. Nothing is decided here; the school is asked about them on this page when the next session starts.
 */
export function RunningFees({ items, year }: { items: SpecialFeesStudent[]; year: string }) {
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  // Somebody chosen by the school admin may have no right to the fees themselves.
  const opens = canOnSchool(useAppSelector((state) => state.auth.user), "fees.view", "fees.collect", "fees.manage");
  if (items.length === 0) return null;
  const found = items.length > SEARCH_FROM ? findSpecial(items, search) : items;
  const shown = all ? found : found.slice(0, FIRST);

  return (
    <section aria-label={`Special fees in ${year}`} className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-background px-4 py-3">
        <div>
          <h2 className="text-section-heading">Special fees in {year}</h2>
          <p className="text-xs text-foreground-muted">When the next session starts, you choose here who keeps them.</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full">
          <p className="text-xs font-semibold text-foreground-muted">{plural(items.length, "student")}</p>
          {items.length > SEARCH_FROM && (
            <div className="w-full sm:w-72">
              <Input aria-label="Search students with special fees" icon={Search} placeholder="Search name, class or reason" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          )}
        </div>
      </div>
      {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-foreground-muted">No student matches.</p>}
      <ul className="divide-y divide-surface-muted">
        {shown.map((x) => (
          <SpecialFeeRow key={x.studentId} x={x}>
            {opens && (
              <Link
                to={`/fees/students/${x.studentId}`}
                aria-label={`${x.name}: Open fees`}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary/30 bg-surface px-3 text-sm font-semibold text-primary-deep transition-colors hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
              >
                Open fees
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </SpecialFeeRow>
        ))}
      </ul>
      {found.length > shown.length && (
        <div className="border-t border-border px-4 py-3 text-center">
          <Button size="sm" variant="outline" onClick={() => setAll(true)}>
            Show all {found.length}
          </Button>
        </div>
      )}
    </section>
  );
}
