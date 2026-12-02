import { PAYMENT_MODES } from "../../../constants/fees";
import type { LeavingFeesState } from "../../../hooks/useLeavingFees";
import type { PaymentMode } from "../../../types";
import { monthLabel, rupees } from "../../../utils/fees";
import { cn } from "../../../utils/helpers";
import { Button } from "../../ui/Button";
import { Field } from "../../ui/Field";
import { Input } from "../../ui/Input";
import { Select } from "../../ui/Select";
import { Skeleton } from "../../ui/Skeleton";
import { Switch } from "../../ui/Switch";

function Figure({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl px-3 py-2", strong && amount > 0 ? "bg-warning-soft" : "bg-surface-muted")}>
      <dt className="text-xs text-foreground-muted">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{rupees(amount)}</dd>
    </div>
  );
}

/**
 * The fees of a student who is leaving, inside the leaving window: the month charged up to, what it comes to, the final fee the school
 * writes, what is paid and still due, and money to give back. `onCollect` (for someone who takes payments) opens the payment window.
 */
export function LeavingFees({ name, state, onCollect }: { name: string; state: LeavingFeesState; onCollect?: () => void }) {
  const { preview, fees } = state;
  if (state.failed) return <p className="text-sm text-danger">Could not read the fees.</p>;
  if (!preview) return state.loading ? <Skeleton className="h-24 rounded-xl" /> : null;
  if (!fees && preview.earlierDue <= 0) return null;
  return (
    // Two columns where there is room (the sum at the left, what is decided and due at the right), so the window fits without scrolling.
    <section aria-label={`Fees of ${name}`} className={cn("grid items-start gap-4 rounded-xl border border-border p-3 text-foreground", fees && "sm:grid-cols-2")}>
      {fees && (
        <div className="space-y-2">
          <Field id="leaving-month" label="Fee up to" quiet>
            <Select id="leaving-month" value={state.month} options={fees.months.map((m) => ({ value: m, label: monthLabel(m) }))} onChange={state.setMonth} />
          </Field>
          <div className="max-h-44 overflow-y-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-surface-muted">
                {fees.parts.map((p, i) => (
                  <tr key={i}>
                    <th scope="row" className="py-1.5 pr-3 text-left font-medium">
                      {p.name}
                    </th>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{rupees(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="space-y-3">
        {fees && state.mayChange && (
          <Field id="leaving-final" label="Final fee" error={state.errors.finalFee}>
            <Input id="leaving-final" type="number" inputMode="decimal" min={0} prefix="₹" value={state.finalText} aria-invalid={!!state.errors.finalFee} onChange={(e) => state.setFinal(e.target.value)} />
          </Field>
        )}
        <dl className={cn("grid grid-cols-2 gap-2", state.earlierDue > 0 && "grid-cols-3")}>
          {fees && <Figure label="Paid" amount={fees.paid} />}
          {fees && <Figure label="Still due" amount={state.currentDue} strong />}
          {state.earlierDue > 0 && <Figure label="Earlier years" amount={state.earlierDue} strong />}
        </dl>
        {state.extra > 0 && (
          <>
            <Switch checked={state.giveBack} onChange={state.setGiveBack}>
              {`${rupees(state.extra)} more is paid: give it back now`}
            </Switch>
            {state.giveBack && (
              <div className="grid grid-cols-2 gap-3">
                <Field id="leaving-mode" label="Given back by">
                  <Select id="leaving-mode" value={state.mode} options={PAYMENT_MODES} onChange={(v) => state.setMode(v as PaymentMode)} />
                </Field>
                {state.mode !== "cash" && (
                  <Field id="leaving-reference" label="Number" optional={state.mode !== "cheque" && state.mode !== "dd"} error={state.errors.reference}>
                    <Input id="leaving-reference" value={state.reference} maxLength={60} autoComplete="off" onChange={(e) => state.setReference(e.target.value)} />
                  </Field>
                )}
              </div>
            )}
          </>
        )}
        {onCollect && state.currentDue > 0 && (
          <Button type="button" variant="outline" size="sm" className="w-full" onClick={onCollect}>
            Collect fee
          </Button>
        )}
      </div>
    </section>
  );
}
