import { ChevronRight } from "lucide-react";
import type { FeeClassTotals } from "../../types";
import { countWords, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";

/**
 * Every class as a card (2026-12-07, owner: the table of Student fees as cards): its name and students, what it should pay, has paid, still
 * owes and owes now, with a bar of how much is paid. A click anywhere on the card opens the class (its name is the button, stretched over the
 * card): on Student fees to see its students, on Submit fees to choose one of them.
 */
export function ClassMoneyCards({ classes, open, label }: { classes: FeeClassTotals[]; open: (id: string) => void; label: string }) {
  return (
    <section aria-label={label}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {classes.map((c) => {
          const share = c.total > 0 ? Math.min(100, Math.round((c.paid / c.total) * 100)) : 0;
          return (
            <li key={c.id}>
              <article aria-label={c.name} className="group relative flex h-full flex-col rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-card transition-colors hover:border-primary/50 has-[button:focus-visible]:ring-4 has-[button:focus-visible]:ring-primary/20">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-foreground">
                      <button type="button" aria-label={`Open ${c.name}`} onClick={() => open(c.id)} className="cursor-pointer text-left after:absolute after:inset-0 after:rounded-[var(--radius-card)] focus-visible:outline-none">
                        {c.name}
                      </button>
                    </h3>
                    <p className="text-xs text-foreground-muted">{countWords(c.students, "student")}</p>
                  </div>
                  <ChevronRight className="mt-0.5 size-5 shrink-0 text-foreground-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
                </div>

                <p className="mt-3 text-xs font-semibold text-foreground-muted">Still to pay</p>
                <p className="text-xl font-bold text-foreground tabular-nums">{rupees(c.due)}</p>
                <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                  <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
                </div>
                <p className="mt-1 text-xs text-foreground-muted">{`${share}% paid`}</p>

                <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-secondary">Total fee</dt>
                    <dd className="font-semibold tabular-nums">{rupees(c.total)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-secondary">Paid</dt>
                    <dd className="font-semibold text-success tabular-nums">{rupees(c.paid)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-foreground-secondary">To pay now</dt>
                    <dd className={cn("font-semibold tabular-nums", c.dueNow > 0 && "text-danger")}>{rupees(c.dueNow)}</dd>
                  </div>
                </dl>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
