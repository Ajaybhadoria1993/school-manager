import { useRef, useState } from "react";
import { CalendarRange, Lock, Plus, RotateCcw, Trash2 } from "lucide-react";
import { MAX_INSTALMENTS, PLAN_TYPES } from "../../constants/fees";
import { useSaveStudentPlanMutation } from "../../redux/api/feesApi";
import type { AccountView, FeeAccount, PlanType } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { equalSplit, fieldErrorsOf, ordinal, rupees, studentPlan } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { StudentTags } from "../students/StudentTags";
import { Badge } from "../ui/Badge";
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
 * How one student pays the yearly fee (2026-12-07, owner: a family may pay at once, in instalments or on days of its own): Monthly, Every 3
 * months, Every 6 months, Once or Custom, like the class's own window. Instalments with money on them, even part paid, are shown locked; what is
 * left of the yearly fee is placed on the days chosen and must add up to it. One button saves (`PUT /fees/students/:id/plan`).
 */
export function StudentPlanDialog({ account, view, onClose, onUseClassFees }: { account: FeeAccount; view: AccountView; onClose: () => void; onUseClassFees?: () => void }) {
  const { year } = account;
  const plan = studentPlan(account.lines, year, account.today);
  const total = plan.rest;
  const nextKey = useRef(0);
  const row = (dueDate: string, amount: string): Row => ({ key: nextKey.current++, dueDate, amount });
  const [type, setType] = useState<PlanType>(plan.type);
  const [rows, setRows] = useState<Row[]>(() => plan.rows.map((r) => row(r.dueDate, String(r.amount))));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, saving] = useSaveStudentPlanMutation();
  const { push } = useToast();

  const planned = rows.reduce((sum, r) => sum + paise(Number(r.amount) || 0), 0) / 100;
  const left = (paise(total) - paise(planned)) / 100;
  const set = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const pick = (next: PlanType) => {
    setType(next);
    setErrors({});
    if (next !== "custom") setRows(plan.rowsOf(next).map((r) => row(r.dueDate, String(r.amount))));
  };
  const splitEqually = () => {
    const amounts = equalSplit(total, rows.length);
    setRows((all) => all.map((r, i) => ({ ...r, amount: String(amounts[i]) })));
  };
  const number = plan.kept.length;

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
    if (paise(planned) !== paise(total)) local.instalments = `The instalments add up to ${rupees(planned)}, but ${rupees(total)} of the yearly fee is to be placed`;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ view, body: { type, instalments: rows.map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) })) } }).unwrap();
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
      title={`How ${account.student.name} pays the yearly fee`}
      beside={<StudentTags id={account.student.id} className="ml-0" />}
      icon={CalendarRange}
      size="lg"
      busy={saving.isLoading}
      onClose={onClose}
      footer={
        <>
          {onUseClassFees && (
            <Button variant="outline" className="sm:mr-auto" onClick={onUseClassFees} disabled={saving.isLoading}>
              <RotateCcw className="size-4" aria-hidden />
              Use class fees
            </Button>
          )}
          <CancelButton onClose={onClose} disabled={saving.isLoading} />
          <Button onClick={() => void submit()} loading={saving.isLoading}>
            Save instalments
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {plan.kept.length > 0 && (
          <ul aria-label="Paid instalments" className="space-y-2">
            {plan.kept.map((l) => (
              <li key={l.id} aria-label={`${l.name}, paid, cannot be changed`} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-sm">
                <Lock className="size-4 text-foreground-muted" aria-hidden />
                <span className="font-semibold">{l.name}</span>
                <span className="text-foreground-muted">{formatDay(l.dueDate)}</span>
                <span className="ml-auto font-semibold tabular-nums">{rupees(l.amount)}</span>
                {/* A part paid keeps only what is paid on it: the rest is placed below (2026-12-27). */}
                <Badge tone="success">Paid</Badge>
              </li>
            ))}
          </ul>
        )}
        <ChipPicker label="How it is paid" value={type} onChange={(v) => pick(v as PlanType)} options={PLAN_TYPES} />
        {type === "anytime" ? (
          <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-deep">{`${rupees(total)}, paid any time till ${formatDay(year.endDate)}`}</p>
        ) : (
          <>
            <ol className="space-y-3">
              {rows.map((r, i) => (
                <li key={r.key} className="grid grid-cols-[3rem_minmax(0,1fr)_minmax(0,9rem)_2.5rem] items-start gap-2">
                  <span className="pt-2.5 text-sm font-semibold text-foreground-muted">{ordinal(number + i + 1)}</span>
                  <Field id={`student-instalment-day-${r.key}`} label={`Due date of instalment ${i + 1}`} hideLabel quiet error={errors[`instalments.${i}.dueDate`]}>
                    <DateBox
                      id={`student-instalment-day-${r.key}`}
                      label={`Due date of instalment ${i + 1}`}
                      value={r.dueDate}
                      onChange={(day) => set(r.key, { dueDate: day })}
                      min={year.startDate}
                      max={year.endDate}
                      invalid={!!errors[`instalments.${i}.dueDate`]}
                      clearable={false}
                    />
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
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
