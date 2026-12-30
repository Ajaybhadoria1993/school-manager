import { KIND_LOOK } from "../../constants/feeLook";
import { PLAN_TYPES } from "../../constants/fees";
import type { ClassFees, FeeGroup, StudentType } from "../../types";
import { rupees, sumOf } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

/** What a card shows, in the order of a class's page (2026-12-07, owner): at admission, the yearly fee, the separate fees. */
const ROWS: { group: FeeGroup; label: string }[] = [
  { group: "admission", label: "At admission" },
  { group: "yearly", label: "Yearly fee" },
  { group: "separate", label: "Separate fees" },
];

function ClassCard({ klass, shown, who, open }: { klass: ClassFees; shown: FeeGroup[]; who: StudentType; open: () => void }) {
  const set = klass.items.length > 0;
  const way = PLAN_TYPES.find((t) => t.value === klass.plan?.type)?.label ?? "Not chosen";
  const total = who === "old" ? klass.totals.existingStudent : klass.totals.newStudent;
  return (
    <article aria-label={klass.name} className="flex h-full flex-col rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card transition-colors hover:border-primary/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold text-foreground">{klass.name}</h3>
          {klass.department && <p className="text-xs text-foreground-muted">{klass.department}</p>}
          {/* Until somebody changes this class's fees: which classes are still to be looked at in a new session. */}
          {klass.sameAs && <p className="text-xs text-foreground-muted">Same as {klass.sameAs}</p>}
        </div>
        {!set && <Badge tone="neutral">Not set</Badge>}
      </div>

      <dl className="mt-3 flex-1 space-y-2.5 text-sm">
        {ROWS.filter((r) => shown.includes(r.group)).map((r) => {
          const look = KIND_LOOK[r.group];
          return (
            <div key={r.group} className="flex items-start gap-2.5">
              <span aria-hidden className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", look.tone)}>
                <look.icon className="size-3.5" />
              </span>
              <dt className="min-w-0 flex-1 text-foreground-secondary">
                {r.label}
                {r.group === "yearly" && set && <span className="block text-xs text-foreground-muted">{way}</span>}
              </dt>
              <dd className="font-semibold text-foreground tabular-nums">{set ? rupees(sumOf(klass, r.group, who)) : "-"}</dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
        <span className="text-sm font-semibold text-foreground-secondary">Total</span>
        <span className="text-lg font-bold text-foreground tabular-nums">{set ? rupees(total) : "-"}</span>
      </div>
      <Button variant={set ? "outline" : "primary"} className="mt-3 w-full" aria-label={`View ${klass.name}`} onClick={open}>
        {set ? "View fees" : "Set fees"}
      </Button>
    </article>
  );
}

/**
 * Every class as a card (2026-12-07, owner: the table was confusing): what is paid at admission, the yearly fee and how it is paid, the
 * separate fees and the total, in the money of the open tab's students. A kind of fee chosen in the filter leaves only its line.
 */
export function ClassFeeCards({ classes, type, who, open }: { classes: ClassFees[]; type: "all" | FeeGroup; who: StudentType; open: (id: string) => void }) {
  const shown = type === "all" ? ROWS.map((r) => r.group) : [type];
  return (
    <section aria-label="Fees of every class">
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {classes.map((c) => (
          <li key={c.id}>
            <ClassCard klass={c} shown={shown} who={who} open={() => open(c.id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
