import type { ReactNode } from "react";
import { BadgePercent, Pencil, Plus, Trash2 } from "lucide-react";
import { KIND_LOOK } from "../../constants/feeLook";
import { PLAN_TYPES } from "../../constants/fees";
import type { ClassFees, FeeItem, FeeSection, PlanType, StudentType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { amountFor, ordinal, otherType, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

/** What the page opens from a part. */
export type FeeAction =
  | { kind: "item"; section?: FeeSection; item?: FeeItem }
  | { kind: "plan"; way: PlanType }
  | { kind: "discount" }
  | { kind: "removeItem"; item: FeeItem }
  | { kind: "removeDiscount" };

const TH = "whitespace-nowrap px-4 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-foreground-muted";

/**
 * One part of a class's fees (2026-12-07, owner: simple, nothing to open or close): its icon, its name and a line under it, what it holds at
 * the right (₹7,000, 4 instalments), its own Add, then its fees.
 */
export function FeePart({ kind, title, hint, badge, add, children }: { kind: FeeSection["kind"]; title: string; hint: string; badge?: string; add?: ReactNode; children: ReactNode }) {
  const look = KIND_LOOK[kind];
  return (
    <section aria-label={title} className="h-full">
      <Card className="h-full overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
          <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", look.tone)}>
            <look.icon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[15px] font-bold text-foreground">{title}</h3>
            <p className="text-xs text-foreground-muted">{hint}</p>
          </div>
          {badge && <span className="shrink-0 text-base font-bold text-foreground tabular-nums">{badge}</span>}
          {add}
        </div>
        <div className="border-t border-border">{children}</div>
      </Card>
    </section>
  );
}

/** An empty part: what it says, with the part's Add inside it, where the eye already is. */
export function EmptyPart({ text, add }: { text: string; add?: ReactNode }) {
  return (
    <div className="m-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3">
      <p className="text-sm text-foreground-muted">{text}</p>
      {add}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="px-4 py-4 text-sm text-foreground-muted">{children}</p>;

/** An amount in its column; "-" where that student pays nothing. */
const money = (amount: number) => (amount > 0 ? rupees(amount) : "-");
const AMOUNT = "w-36 whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums";

/**
 * The fees of one part as the open tab's students (`who`) pay them: name, due date (separate fees), amount, and change / remove. A fee the
 * other kind pays a different amount says it underneath. One these students do not pay stays in the list, to be given an amount, with
 * nothing of theirs to remove. `totalled` adds a Total row.
 */
export function FeeRows({ label, items, who, dated, mayChange, act, totalled }: { label: string; items: FeeItem[]; who: StudentType; dated?: boolean; mayChange: boolean; act: (a: FeeAction) => void; totalled?: boolean }) {
  const total = items.filter((i) => !i.optional).reduce((sum, i) => sum + amountFor(i, who), 0);
  const otherWord = who === "new" ? "Old" : "New";
  return (
    <div className="relative overflow-x-auto">
      <table aria-label={label} className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-background">
            <th scope="col" className={TH}>Fee</th>
            {dated && <th scope="col" className={TH}>Due date</th>}
            <th scope="col" className={cn(TH, "text-right")}>Amount</th>
            {mayChange && <th scope="col" className="w-24"><span className="sr-only">Change</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-muted">
          {items.map((i) => (
            <tr key={i.id}>
              <th scope="row" className="px-4 py-2.5 text-left font-semibold">
                {i.name}
                {i.optional && (
                  <Badge tone="warning" className="ml-2">
                    Only if wanted
                  </Badge>
                )}
                {i.refundable && (
                  <Badge tone="success" className="ml-2">
                    Returned
                  </Badge>
                )}
              </th>
              {dated && <td className="whitespace-nowrap px-4 py-2.5 text-foreground-muted">{i.dueDate ? formatDay(i.dueDate) : "-"}</td>}
              <td className={AMOUNT}>
                {money(amountFor(i, who))}
                {amountFor(i, otherType(who)) > 0 && amountFor(i, otherType(who)) !== amountFor(i, who) && <span className="block text-xs font-normal text-foreground-muted">{`${otherWord} ${rupees(amountFor(i, otherType(who)))}`}</span>}
              </td>
              {mayChange && (
                <td className="w-24 px-2 py-1.5 text-right">
                  {/* The pencil keeps its place when there is no bin beside it. */}
                  <span className="inline-flex gap-1">
                    <Button variant="ghost" size="sm" aria-label={`Change ${i.name}`} onClick={() => act({ kind: "item", item: i })}>
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    {amountFor(i, who) > 0 ? (
                      <Button variant="ghost" size="sm" aria-label={`Remove ${i.name}`} onClick={() => act({ kind: "removeItem", item: i })}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    ) : (
                      <span aria-hidden className="inline-block w-11" />
                    )}
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
        {totalled && (
          <tfoot>
            <tr className="border-t border-border bg-primary-soft/50">
              <th scope="row" className="px-4 py-2.5 text-left font-bold">
                Total
              </th>
              {dated && <td />}
              <td className={cn(AMOUNT, "text-base font-bold")}>{rupees(total)}</td>
              {mayChange && <td />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** How the yearly fee is paid: the way chosen, its instalments (as the open tab's students pay them), and the discount for paying at once. */
export function PaidPart({ klass, who, mayChange, act }: { klass: ClassFees; who: StudentType; mayChange: boolean; act: (a: FeeAction) => void }) {
  const { plan, fullPay } = klass;
  const { yearly, oldYearly } = klass.totals;
  if (yearly === 0 && oldYearly === 0) return <Empty>Add the yearly fee first</Empty>;
  return (
    <div className="space-y-3 py-3">
      {mayChange && (
        <div className="flex flex-wrap items-center gap-2 px-4">
          {PLAN_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={plan?.type === t.value}
              onClick={() => act({ kind: "plan", way: t.value })}
              className={cn(
                "h-9 cursor-pointer rounded-xl border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20",
                plan?.type === t.value ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/30" : "border-border bg-surface hover:border-primary/50"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {!plan && <Empty>Not chosen yet</Empty>}

      {plan?.type === "anytime" && (
        <p className="mx-4 rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-deep">{`${money(who === "old" ? (plan.instalments[0]?.oldAmount ?? 0) : yearly > 0 ? (plan.instalments[0]?.amount ?? 0) : 0)}, paid any time till ${formatDay(plan.instalments[0]?.dueDate ?? "")}`}</p>
      )}

      {plan && plan.type !== "anytime" && (
        <div className="relative overflow-x-auto">
          <table aria-label={`Instalments of ${klass.name}`} className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-border bg-background">
                <th scope="col" className={TH}>Instalment</th>
                <th scope="col" className={TH}>Due date</th>
                <th scope="col" className={cn(TH, "text-right")}>Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-muted">
              {plan.instalments.map((i, n) => (
                <tr key={i.dueDate}>
                  <th scope="row" className="px-4 py-2 text-left font-semibold">{ordinal(n + 1)}</th>
                  <td className="whitespace-nowrap px-4 py-2 text-foreground-muted">{formatDay(i.dueDate)}</td>
                  <td className={cn(AMOUNT, "py-2")}>{money(who === "old" ? i.oldAmount : yearly > 0 ? i.amount : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {plan && !plan.matches && (
        <div role="status" className="mx-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm font-medium text-warning">
          <span>{`The instalments add up to ${rupees(plan.total)}, but the yearly fee is ${rupees(yearly || oldYearly)}.`}</span>
          {mayChange && (
            <Button variant="outline" size="sm" onClick={() => act({ kind: "plan", way: plan.type })}>
              Fix instalments
            </Button>
          )}
        </div>
      )}

      {fullPay ? (
        <div className="mx-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-success-soft px-3 py-2 text-sm font-semibold text-success">
          <span>{`Pay all at once by ${formatDay(fullPay.lastDay)}: ${fullPay.percent}% off${fullPay.itemNames.length ? ` ${fullPay.itemNames.join(", ")}` : ""} = ${rupees(who === "old" ? fullPay.oldYearly : fullPay.yearly)}`}</span>
          {mayChange && (
            <span className="flex gap-2">
              <Button variant="outline" size="sm" aria-label="Change discount" onClick={() => act({ kind: "discount" })}>
                <Pencil className="size-4" aria-hidden />
                Change
              </Button>
              <Button variant="outline" size="sm" aria-label="Remove discount" onClick={() => act({ kind: "removeDiscount" })}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </span>
          )}
        </div>
      ) : (
        mayChange && (
          <div className="px-4">
            <Button variant="outline" size="sm" onClick={() => act({ kind: "discount" })}>
              <BadgePercent className="size-4" aria-hidden />
              Add discount for paying at once
            </Button>
          </div>
        )
      )}
    </div>
  );
}

/** A part's own Add button. */
export function AddButton({ label, onClick, text = "Add" }: { label: string; onClick: () => void; text?: string }) {
  return (
    <Button variant="outline" size="sm" aria-label={label} onClick={onClick}>
      <Plus className="size-4" aria-hidden />
      {text}
    </Button>
  );
}
