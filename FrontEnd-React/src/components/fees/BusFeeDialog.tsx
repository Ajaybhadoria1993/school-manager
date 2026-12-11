import { atMostTwoDecimals } from "../../utils/money";
import { useState } from "react";
import { Bus, Lock } from "lucide-react";
import { useSetBusMutation } from "../../redux/api/feesApi";
import type { AccountView, BusBody, FeeAccount } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { BUS_YEAR_NAME, busMonthName, fieldErrorsOf, fitsRupees, monthsOf, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";

const WAYS = [
  { value: "months", label: "Each month" },
  { value: "year", label: "Once for the year" },
] as const;
type Way = (typeof WAYS)[number]["value"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (month: string) => `${SHORT[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** An amount typed, or the problem with it. */
function money(text: string): { value: number | null; problem?: string } {
  const t = text.trim();
  if (!t) return { value: null, problem: "Enter the amount" };
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0 || !fitsRupees(t)) return { value: null, problem: "Enter an amount above 0" };
  if (!atMostTwoDecimals(n)) return { value: null, problem: "Use at most two decimals (paise)" };
  return { value: n };
}

/**
 * The bus fee of one student (2026-12-07, owner: "on karna ho to kuch maheene, ya yearly pure saal"). Off, so much a month for the months
 * ticked (each due on the 10th), or one sum for the whole year. Starts from the stop's monthly fee (Transport); a month already paid stays ticked.
 */
export function BusFeeDialog({ account, view, onClose }: { account: FeeAccount; view: AccountView; onClose: () => void }) {
  const { bus, busStop, year, today } = account;
  const all = monthsOf(year.startDate, year.endDate);
  const busLines = account.lines.filter((l) => l.kind === "bus");
  const paid = busLines.filter((l) => l.paid + l.off > 0);
  const paidMonths = new Set(all.filter((m) => paid.some((l) => l.name === busMonthName(m))));
  const paidYear = paid.some((l) => l.name === BUS_YEAR_NAME);
  const stopFee = busStop?.fee ?? null;
  const fromNow = all.filter((m) => m >= today.slice(0, 7));

  const [on, setOn] = useState(bus !== null);
  const [way, setWay] = useState<Way>(bus?.way ?? (paidYear ? "year" : "months"));
  const [monthly, setMonthly] = useState(bus?.way === "months" ? String(bus.amount) : stopFee != null ? String(stopFee) : "");
  const [yearly, setYearly] = useState(bus?.way === "year" ? String(bus.amount) : stopFee != null ? String(stopFee * all.length) : "");
  const [months, setMonths] = useState<Set<string>>(() => new Set([...(bus?.way === "months" ? bus.months : fromNow), ...paidMonths]));
  const [dueDate, setDueDate] = useState(bus?.dueDate ?? (today < year.startDate ? year.startDate : today > year.endDate ? year.endDate : today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSetBusMutation();
  const { push } = useToast();

  const toggle = (m: string) =>
    setMonths((now) => {
      const next = new Set(now);
      if (next.has(m)) next.delete(m);
      else next.add(m);
      return next;
    });

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    let body: BusBody = { bus: null };
    if (on && way === "months") {
      const a = money(monthly);
      if (a.problem) local["bus.amount"] = a.problem;
      if (months.size === 0) local["bus.months"] = "Choose at least one month";
      body = { bus: { way: "months", amount: a.value ?? 0, months: all.filter((m) => months.has(m)) } };
    } else if (on) {
      const a = money(yearly);
      if (a.problem) local["bus.amount"] = a.problem;
      if (!dueDate) local["bus.dueDate"] = "Choose the due date";
      body = { bus: { way: "year", amount: a.value ?? 0, dueDate } };
    }
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ view, body }).unwrap();
      push("success", "Bus fee saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 && !server["bus.way"] ? null : (server["bus.way"] ?? getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  const perMonth = money(monthly).value;
  const paidSum = paid.reduce((s, l) => s + l.paid + l.off, 0);
  return (
    <AppModal
      title="Bus fee"
      icon={Bus}
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {busStop && <p className="text-sm font-medium text-foreground-muted">{[busStop.route, busStop.stop, stopFee != null ? `${rupees(stopFee)} a month` : null].filter(Boolean).join(" · ")}</p>}
        <Switch checked={on} onChange={setOn}>
          Bus fee
        </Switch>
        {!on && paidSum > 0 && <p className="text-sm">{`${rupees(paidSum)} paid of the bus fee stays.`}</p>}
        {on && (
          <>
            <ChipPicker label="Paid" options={WAYS} value={way} onChange={(v) => setWay(v as Way)} />
            {way === "months" ? (
              <>
                <Field id="bus-monthly" label="Fee for each month" error={errors["bus.amount"]}>
                  <Input id="bus-monthly" type="number" inputMode="decimal" min={0} prefix="₹" value={monthly} aria-invalid={!!errors["bus.amount"]} onChange={(e) => setMonthly(e.target.value)} />
                </Field>
                <fieldset>
                  <legend className="mb-2 text-sm font-semibold">Months</legend>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {all.map((m) => {
                      const locked = paidMonths.has(m);
                      const picked = months.has(m);
                      return (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={picked}
                          aria-label={locked ? `${short(m)}, paid` : short(m)}
                          disabled={locked}
                          onClick={() => toggle(m)}
                          className={cn(
                            "inline-flex h-9 items-center justify-center gap-1 rounded-xl border text-sm font-semibold transition-colors",
                            picked ? "border-transparent bg-primary-soft text-primary-deep ring-2 ring-inset ring-primary/25" : "border-border bg-surface text-foreground hover:border-primary/50",
                            locked && "cursor-not-allowed opacity-70"
                          )}
                        >
                          {locked && <Lock className="size-3.5" aria-hidden />}
                          {short(m)}
                        </button>
                      );
                    })}
                  </div>
                  {errors["bus.months"] && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
                      {errors["bus.months"]}
                    </p>
                  )}
                </fieldset>
                {perMonth !== null && months.size > 0 && (
                  <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-medium text-primary-deep">{`${months.size} ${months.size === 1 ? "month" : "months"} × ${rupees(perMonth)} = ${rupees(Math.round(perMonth * months.size * 100) / 100)}, each due on the 10th`}</p>
                )}
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="bus-yearly" label="Fee for the year" error={errors["bus.amount"]}>
                  <Input id="bus-yearly" type="number" inputMode="decimal" min={0} prefix="₹" value={yearly} disabled={paidYear} aria-invalid={!!errors["bus.amount"]} onChange={(e) => setYearly(e.target.value)} />
                </Field>
                <Field id="bus-due" label="Due date" error={errors["bus.dueDate"]}>
                  <DateBox id="bus-due" label="Due date" value={dueDate} onChange={setDueDate} min={year.startDate} max={year.endDate} invalid={!!errors["bus.dueDate"]} clearable={false} />
                </Field>
              </div>
            )}
          </>
        )}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
