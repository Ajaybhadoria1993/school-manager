import { useRef, useState } from "react";
import { CalendarRange, Plus, Trash2 } from "lucide-react";
import { MAX_INSTALMENTS, PLAN_TYPES } from "../../constants/fees";
import { useSaveFeePlanMutation } from "../../redux/api/feesApi";
import type { ClassFees, FeeStructure, PlanType } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { equalSplit, fieldErrorsOf, ordinal, planDates, rupees } from "../../utils/fees";
import { formatDay } from "../../utils/academicYear";
import { cn } from "../../utils/helpers";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { useToast } from "../ui/toast-context";

interface Row {
  key: number;
  dueDate: string;
  amount: string;
}

const paise = (n: number) => Math.round(n * 100);

/**
 * How the yearly fee of a class is paid: choosing a way fills in the due dates and equal amounts; every date and amount may be changed
 * (adding or taking off an instalment makes it Custom). The amounts must add up to the yearly fee. One button saves.
 */
export function PlanDialog({ klass, year, way, onClose }: { klass: ClassFees; year: NonNullable<FeeStructure["year"]>; way: PlanType; onClose: () => void }) {
  // The amounts written here are a new student's (an old one's where new students pay no yearly fee); old students pay their own yearly fee on
  // the same dates.
  const { yearly, oldYearly } = klass.totals;
  const total = yearly || oldYearly;
  const nextKey = useRef(0);
  const row = (dueDate: string, amount: string): Row => ({ key: nextKey.current++, dueDate, amount });
  /** The rows a way of paying starts with: its dates, the yearly fee split equally. */
  const rowsOf = (type: Exclude<PlanType, "custom">) => {
    const dates = planDates(type, year.startDate, year.endDate);
    const amounts = equalSplit(total, dates.length);
    return dates.map((date, i) => row(date, String(amounts[i])));
  };

  const [type, setType] = useState<PlanType>(way);
  const [rows, setRows] = useState<Row[]>(() => {
    // The way the class has now opens with its own dates and amounts, and so does Custom.
    if (klass.plan && (klass.plan.type === way || way === "custom")) return klass.plan.instalments.map((i) => row(i.dueDate, String(i.amount)));
    return rowsOf(way === "custom" ? "once" : way);
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveFeePlanMutation();
  const { push } = useToast();

  const planned = rows.reduce((sum, r) => sum + paise(Number(r.amount) || 0), 0) / 100;
  const left = (paise(total) - paise(planned)) / 100;
  const set = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const pick = (next: PlanType) => {
    setType(next);
    setErrors({});
    if (next !== "custom") setRows(rowsOf(next));
  };
  const splitEqually = () => {
    const amounts = equalSplit(total, rows.length);
    setRows((all) => all.map((r, i) => ({ ...r, amount: String(amounts[i]) })));
  };

  async function submit() {
    setProblem(null);
    const local: Record<string, string> = {};
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      if (!r.dueDate) local[`instalments.${i}.dueDate`] = "Choose the due date";
      else if (r.dueDate < year.startDate || r.dueDate > year.endDate) local[`instalments.${i}.dueDate`] = `Choose a day in ${year.name}`;
      else if (seen.has(r.dueDate)) local[`instalments.${i}.dueDate`] = "Each instalment needs its own date";
      seen.add(r.dueDate);
      const amount = Number(r.amount);
      if (!(amount > 0)) local[`instalments.${i}.amount`] = "Enter an amount above 0";
      else if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) local[`instalments.${i}.amount`] = "Use at most two decimals (paise)";
    });
    if (paise(planned) !== paise(total)) local.instalments = `The instalments add up to ${rupees(planned)}, but the yearly fee is ${rupees(total)}`;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ classId: klass.id, body: { type, instalments: rows.map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) })) } }).unwrap();
      push("success", "Instalments saved");
      onClose();
    } catch (err) {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    }
  }

  return (
    <AppModal
      title={`How the yearly fee is paid (${klass.name})`}
      icon={CalendarRange}
      size="lg"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save instalments
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <ChipPicker label="How it is paid" value={type} onChange={(v) => pick(v as PlanType)} options={PLAN_TYPES} />
        {type === "anytime" ? (
          <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-deep">{`${rupees(total)}, paid any time till ${formatDay(year.endDate)}`}</p>
        ) : (
          <>
            <ol className="space-y-3">
              {rows.map((r, i) => (
                <li key={r.key} className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,9rem)_2.5rem] items-start gap-2">
                  <span className="pt-2.5 text-sm font-semibold text-foreground-muted">{ordinal(i + 1)}</span>
                  <Field id={`instalment-day-${r.key}`} label={`Due date of instalment ${i + 1}`} hideLabel quiet error={errors[`instalments.${i}.dueDate`]}>
                    <DateBox id={`instalment-day-${r.key}`} label={`Due date of instalment ${i + 1}`} value={r.dueDate} onChange={(day) => set(r.key, { dueDate: day })} min={year.startDate} max={year.endDate} invalid={!!errors[`instalments.${i}.dueDate`]} clearable={false} />
                  </Field>
                  <div>
                    <Input type="number" inputMode="decimal" min={0} prefix="₹" aria-label={`Amount of instalment ${i + 1}`} value={r.amount} aria-invalid={!!errors[`instalments.${i}.amount`]} onChange={(e) => set(r.key, { amount: e.target.value })} />
                    {errors[`instalments.${i}.amount`] && (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
                        {errors[`instalments.${i}.amount`]}
                      </p>
                    )}
                  </div>
                  {rows.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-0.5"
                      aria-label={`Remove instalment ${i + 1}`}
                      onClick={() => {
                        setType("custom");
                        setErrors({});
                        setRows((all) => all.filter((x) => x.key !== r.key));
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={rows.length >= MAX_INSTALMENTS}
                  onClick={() => {
                    setType("custom");
                    setRows((all) => [...all, row("", "")]);
                  }}
                >
                  <Plus className="size-4" aria-hidden />
                  Add instalment
                </Button>
                <Button variant="outline" size="sm" onClick={splitEqually}>
                  Split equally
                </Button>
              </div>
              <p aria-live="polite" className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums", left === 0 ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
                {left === 0 ? `${rupees(planned)} of ${rupees(total)}` : left > 0 ? `${rupees(left)} still to place` : `${rupees(-left)} too much`}
              </p>
            </div>
          </>
        )}
        {errors.instalments && (
          <p role="alert" className="text-xs font-medium text-danger">
            {errors.instalments}
          </p>
        )}
        {yearly > 0 && oldYearly > 0 && oldYearly !== yearly && <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-deep">{`Old students pay ${rupees(oldYearly)} on the same dates`}</p>}
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
