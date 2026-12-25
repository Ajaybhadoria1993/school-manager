import { CalendarClock, Gift } from "lucide-react";
import type { PlanPeriod } from "../../types";
import { formatDate } from "../../utils/helpers";
import { dayAfter } from "../../utils/subscription";

/**
 * What runs now and what comes after it, said wherever the administrator looks at paying. `free`: the school is in its free time (since when,
 * till when). Else `running` is the paid plan of today. `plans` are those paid for (or being paid) that have not started, first one first.
 */
export function PlanNote({ free, running, plans, basicFrom }: { free?: { from: string; till: string }; running?: PlanPeriod | null; plans: PlanPeriod[]; basicFrom?: string }) {
  /** The paid Basic plan is named as Basic; every other plan by how it is paid. */
  const name = (p: PlanPeriod) => (p.from === basicFrom ? "Basic yearly" : p.cycle);
  const Icon = free ? Gift : CalendarClock;
  return (
    <div role="note" className="flex gap-3 rounded-xl border !border-info-line bg-info-soft p-3.5 text-sm">
      <Icon className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
      <div className="space-y-0.5">
        {free ? (
          <>
            <p className="font-semibold text-info">You are in your free period now</p>
            <p className="text-foreground">
              It started on {formatDate(free.from)} and is free till {formatDate(free.till)}.
            </p>
          </>
        ) : (
          running && (
            <p className="text-foreground">
              Your {name(running)} plan goes on till {formatDate(running.to)}.
            </p>
          )
        )}
        {plans.map((plan) => (
          <p key={plan.from} className="font-semibold text-foreground">
            Your {name(plan)} plan starts on {formatDate(plan.from)} and runs till {formatDate(plan.to)}.
          </p>
        ))}
        {free && plans.length === 0 && <p className="font-semibold text-foreground">If you subscribe now, the paid plan starts on {formatDate(dayAfter(free.till))}.</p>}
      </div>
    </div>
  );
}
