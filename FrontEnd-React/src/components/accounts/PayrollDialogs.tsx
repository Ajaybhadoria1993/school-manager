import { useState } from "react";
import { BadgeIndianRupee, Plus, RotateCcw, SlidersHorizontal, Trash2, Wallet } from "lucide-react";
import { MODES_NEEDING_NUMBER, NEEDS_NUMBER_MESSAGE, PAY_MODE_NAMES, PAY_MODES, SALARY_SLIPS_PAUSED } from "../../constants/accounts";
import { useEditSlipMutation, useGiveSalaryMutation, useUndoSalaryMutation, useGetPayPersonQuery, usePayMonthMutation, usePaySlipMutation, useReopenSlipMutation, useSetSalaryMutation } from "../../redux/api/payrollApi";
import type { DeductionRule, PayMode, PayPerson, PayPersonRef, Payslip, SalaryLine } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { monthTitle } from "../../utils/calendar";
import { todayInIndia } from "../../utils/students";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

function problemOf(err: unknown) {
  const e = getApiError(err);
  const details = Array.isArray(e?.details) ? (e?.details as { path?: string; message?: string }[]) : [];
  return {
    errors: Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])) as Record<string, string>,
    message: e?.message ?? "Could not save. Please try again.",
  };
}

/** Salary given: one slip, or every unpaid slip of the month (`month` + `slipIds`). The day, how, and the number of a cheque or transfer. */
export function PayDialog({ slip, month, count, total, onClose }: { slip?: Payslip; month: string; count?: number; total?: number; onClose: () => void }) {
  const today = todayInIndia();
  const [form, setForm] = useState({ paidOn: today, mode: "bank_transfer" as PayMode, reference: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [paySlip, one] = usePaySlipMutation();
  const [payMonth, all] = usePayMonthMutation();
  const { push } = useToast();
  const busy = one.isLoading || all.isLoading;
  const needsNumber = MODES_NEEDING_NUMBER.includes(form.mode);

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.paidOn) local.paidOn = "Choose the day";
    if (needsNumber && !form.reference.trim()) local.reference = NEEDS_NUMBER_MESSAGE;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body = { paidOn: form.paidOn, mode: form.mode, ...(form.reference.trim() && { reference: form.reference.trim() }) };
    try {
      if (slip) await paySlip({ id: slip.id, body }).unwrap();
      else await payMonth({ month, body }).unwrap();
      push("success", slip ? `Salary of ${slip.person.name} paid` : "Salary paid");
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  return (
    <AppModal
      title={slip ? `Pay ${slip.person.name}` : "Pay all salaries"}
      icon={Wallet}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            {slip ? `Pay ${rupees(slip.net)}` : "Pay all"}
          </Button>
        </>
      }
    >
      {!slip && (
        <p className="text-sm">
          {count} unpaid {count === 1 ? "slip" : "slips"}, {rupees(total ?? 0)} in all.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pay-day" label="Paid on" error={errors.paidOn}>
          <DateBox id="pay-day" label="Day paid" value={form.paidOn} onChange={(d) => setForm((f) => ({ ...f, paidOn: d }))} max={today} clearable={false} invalid={!!errors.paidOn} />
        </Field>
        <Field id="pay-mode" label="Paid by">
          <Select id="pay-mode" value={form.mode} onChange={(v) => setForm((f) => ({ ...f, mode: v as PayMode }))} options={PAY_MODES.map((m) => ({ value: m, label: PAY_MODE_NAMES[m] }))} />
        </Field>
        <Field id="pay-ref" label={form.mode === "cheque" ? "Cheque number" : "Transaction number"} optional={!needsNumber} error={errors.reference} className="sm:col-span-2">
          <Input id="pay-ref" value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} maxLength={40} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}

/**
 * A month's salary given without a slip (slips are paused): to one person, or with no person to everyone left (Pay all). Nothing is saved until
 * Save (2026-12-13, owner: "galti se click na ho to modal open rakhna fir hi save karna").
 */
export function GiveSalaryDialog({ person, month, due, onClose }: { person?: PayPerson; month: string; due: { people: number; amount: number }; onClose: () => void }) {
  const today = todayInIndia();
  // What this month still asks for: the whole salary, or what is left after a part of it.
  const toGive = person?.paid?.left ?? person?.salary?.gross ?? 0;
  const [amount, setAmount] = useState(toGive ? String(toGive) : "");
  const [final, setFinal] = useState(false);
  const short = Math.round((toGive - Number(amount)) * 100) / 100;
  const less = Number(amount) > 0 && short > 0;
  const [form, setForm] = useState({ paidOn: today, mode: "cash" as PayMode, reference: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [give, state] = useGiveSalaryMutation();
  const { push } = useToast();
  // Each person of a Pay all has their own cheque or transaction number, so none is asked for it.
  const needsNumber = !!person && MODES_NEEDING_NUMBER.includes(form.mode);

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    const value = Number(amount);
    if (person && (!amount.trim() || !(value > 0))) local.amount = "Enter an amount above 0";
    if (!form.paidOn) local.paidOn = "Choose the day";
    if (needsNumber && !form.reference.trim()) local.reference = NEEDS_NUMBER_MESSAGE;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const done = await give({
        month,
        paidOn: form.paidOn,
        mode: form.mode,
        ...(form.reference.trim() && { reference: form.reference.trim() }),
        ...(person && { people: [{ type: person.type, id: person.id, amount: value, ...(less && final && { final: true }) }] }),
      }).unwrap();
      push("success", person ? `Salary of ${person.name} paid` : `Salary paid to ${done.data.paid}`);
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  return (
    <AppModal
      title={person ? `Pay ${person.name}` : "Pay all salaries"}
      icon={Wallet}
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={state.isLoading}>
            Save
          </Button>
        </>
      }
    >
      <p className="text-sm font-semibold">{person ? monthTitle(month) : `${due.people} ${due.people === 1 ? "person" : "people"} · ${rupees(due.amount)}`}</p>
      {person?.paid && (
        <p className="text-sm text-foreground-muted">
          {rupees(person.paid.amount)} already paid, {rupees(person.paid.left)} left.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {person && (
          <Field id="give-amount" label="Amount (₹)" error={errors.amount} className="sm:col-span-2">
            <Input id="give-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        )}
        {person && less && (
          <div className="space-y-1.5 rounded-xl bg-warning-soft px-4 py-2.5 text-sm font-medium text-warning sm:col-span-2">
            <p>{final ? `${rupees(short)} will not be paid. The month is marked Paid.` : `${rupees(short)} will stay to be paid.`}</p>
            <label className="flex items-center gap-2 text-foreground">
              <input type="checkbox" className="size-4 accent-primary" checked={final} onChange={(e) => setFinal(e.target.checked)} />
              Nothing more to pay (advance or leave cut)
            </label>
          </div>
        )}
        <Field id="give-day" label="Paid on" error={errors.paidOn}>
          <DateBox id="give-day" label="Day paid" value={form.paidOn} onChange={(d) => setForm((f) => ({ ...f, paidOn: d }))} min={`${month}-01`} max={today} clearable={false} invalid={!!errors.paidOn} />
        </Field>
        <Field id="give-mode" label="Paid by">
          <Select id="give-mode" value={form.mode} onChange={(v) => setForm((f) => ({ ...f, mode: v as PayMode }))} options={PAY_MODES.map((m) => ({ value: m, label: PAY_MODE_NAMES[m] }))} />
        </Field>
        {form.mode !== "cash" && (
          <Field id="give-ref" label={form.mode === "cheque" ? "Cheque number" : "Transaction number"} optional={!needsNumber} error={errors.reference} className="sm:col-span-2">
            <Input id="give-ref" value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} maxLength={40} />
          </Field>
        )}
      </div>
      <ModalError message={errors.month ?? problem} />
    </AppModal>
  );
}

/** A salary given by mistake, within its 24 hours: one person's, or a whole Pay all. */
export function UndoSalaryDialog({ target, title, detail, onClose }: { target: { id: string } | { batch: string }; title: string; detail: string; onClose: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [undo, state] = useUndoSalaryMutation();
  const { push } = useToast();

  async function send() {
    setProblem(null);
    try {
      await undo(target).unwrap();
      push("success", "Salary undone");
      onClose();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? "Could not do this. Please try again.");
    }
  }

  return (
    <AppModal
      title={title}
      icon={RotateCcw}
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Keep it
          </Button>
          <Button onClick={() => void send()} loading={state.isLoading}>
            Undo
          </Button>
        </>
      }
    >
      <p className="text-sm">{detail}</p>
      <ModalError message={problem} />
    </AppModal>
  );
}

/** Takes a paid salary back to a draft (a wrong figure, a transfer that failed): why is written down and stays on the slip. */
export function ReopenDialog({ slip, onClose }: { slip: Payslip; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reopen, state] = useReopenSlipMutation();
  const { push } = useToast();

  async function send() {
    if (!reason.trim()) return setError("Write the reason");
    try {
      await reopen({ id: slip.id, reason: reason.trim() }).unwrap();
      push("success", "Salary opened again");
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not do this. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Open ${slip.person.name}'s salary again?`}
      icon={RotateCcw}
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Keep it paid
          </Button>
          <Button onClick={() => void send()} loading={state.isLoading}>
            Open again
          </Button>
        </>
      }
    >
      <p className="text-sm">It goes back to unpaid, so it can be changed and paid again. The reason stays on the slip.</p>
      <Field id="reopen-reason" label="Why" error={error ?? undefined}>
        <Textarea id="reopen-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
      </Field>
    </AppModal>
  );
}

interface LineRow {
  name: string;
  amount: string;
}

/** The accountant's changes to an unpaid slip: her own number of unpaid days (when she does not agree with the attendance) and lines such as a bonus (+) or an advance taken back (-). */
export function SlipEditDialog({ slip, onClose }: { slip: Payslip; onClose: () => void }) {
  const [days, setDays] = useState(slip.unpaidDaysOverride === null ? "" : String(slip.unpaidDaysOverride));
  const [lines, setLines] = useState<LineRow[]>(slip.adjustments.map((a) => ({ name: a.name, amount: String(a.amount) })));
  const [note, setNote] = useState(slip.note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [edit, state] = useEditSlipMutation();
  const { push } = useToast();

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    const d = days.trim() === "" ? null : Number(days);
    if (d !== null && (!(d >= 0) || d > 31 || Math.round(d * 2) !== d * 2)) local.unpaidDays = "Use whole or half days, up to 31";
    const adjustments: SalaryLine[] = [];
    lines.forEach((l, i) => {
      const amount = Number(l.amount);
      if (!l.name.trim()) local[`adjustments.${i}.name`] = "Write the name";
      else if (!l.amount.trim() || !Number.isFinite(amount) || amount === 0) local[`adjustments.${i}.amount`] = "Enter an amount (minus takes off)";
      else adjustments.push({ name: l.name.trim(), amount });
    });
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await edit({ id: slip.id, body: { unpaidDays: d, adjustments, note: note.trim() } }).unwrap();
      push("success", "Saved");
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  return (
    <AppModal
      title={`Change ${slip.person.name}'s slip`}
      icon={SlidersHorizontal}
      size="lg"
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={state.isLoading}>
            Save
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        Attendance says {slip.absentDays} absent and {slip.leaveDays} on leave ({slip.paidLeaves} paid leave{slip.paidLeaves === 1 ? "" : "s"} a month). Unpaid days now: {slip.unpaidDays}.
      </p>
      <Field id="slip-days" label="Unpaid days" optional hint="Leave empty to use the attendance." error={errors.unpaidDays}>
        <Input id="slip-days" type="number" min={0} max={31} step="0.5" value={days} onChange={(e) => setDays(e.target.value)} className="max-w-40" />
      </Field>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Bonus or advance</p>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
            <Field id={`adj-name-${i}`} label="Name" hideLabel error={errors[`adjustments.${i}.name`]}>
              <Input id={`adj-name-${i}`} placeholder="Diwali bonus" value={l.name} maxLength={40} onChange={(e) => setLines((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            </Field>
            <Field id={`adj-amount-${i}`} label="Amount" hideLabel error={errors[`adjustments.${i}.amount`]}>
              <Input id={`adj-amount-${i}`} type="number" step="0.01" placeholder="+ or -" value={l.amount} onChange={(e) => setLines((all) => all.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            </Field>
            <Button variant="ghost" size="sm" aria-label={`Remove line ${i + 1}`} onClick={() => setLines((all) => all.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setLines((all) => [...all, { name: "", amount: "" }])}>
          <Plus className="size-4" aria-hidden />
          Add a line
        </Button>
      </div>
      <Field id="slip-note" label="Note" optional>
        <Textarea id="slip-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </Field>
      <ModalError message={problem} />
    </AppModal>
  );
}

interface DeductionRow {
  name: string;
  kind: "amount" | "percent";
  value: string;
}

/** A person's pay set-up: basic pay, allowances, deductions (a fixed amount or a percentage of the basic) and the paid leaves of a month. */
export function SalaryDialog({ person, onClose }: { person: PayPersonRef; onClose: () => void }) {
  const current = useGetPayPersonQuery({ type: person.type, id: person.id });
  if (current.isLoading) {
    return (
      <AppModal title={`Salary of ${person.name}`} icon={BadgeIndianRupee} onClose={onClose}>
        <p className="text-sm text-foreground-muted">Loading...</p>
      </AppModal>
    );
  }
  return <SalaryForm person={person} start={current.data?.data.salary ?? null} onClose={onClose} />;
}

function SalaryForm({ person, start, onClose }: { person: PayPersonRef; start: { basic: number; allowances: SalaryLine[]; deductions: DeductionRule[]; paidLeaves: number } | null; onClose: () => void }) {
  const [basic, setBasic] = useState(start ? String(start.basic) : "");
  const [paidLeaves, setPaidLeaves] = useState(String(start?.paidLeaves ?? 1));
  const [allowances, setAllowances] = useState<LineRow[]>((start?.allowances ?? []).map((a) => ({ name: a.name, amount: String(a.amount) })));
  const [deductions, setDeductions] = useState<DeductionRow[]>((start?.deductions ?? []).map((d) => ({ name: d.name, kind: d.kind, value: String(d.value) })));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [save, state] = useSetSalaryMutation();
  const { push } = useToast();

  async function send() {
    setProblem(null);
    const local: Record<string, string> = {};
    const b = Number(basic);
    if (!basic.trim() || !(b > 0)) local.basic = "Enter the basic pay";
    const leaves = Number(paidLeaves);
    if (!Number.isInteger(leaves) || leaves < 0 || leaves > 31) local.paidLeaves = "Use whole days";
    const a: SalaryLine[] = [];
    allowances.forEach((l, i) => {
      const amount = Number(l.amount);
      if (!l.name.trim()) local[`allowances.${i}.name`] = "Write the name";
      else if (!l.amount.trim() || !(amount >= 0)) local[`allowances.${i}.amount`] = "Enter the amount";
      else a.push({ name: l.name.trim(), amount });
    });
    const d: DeductionRule[] = [];
    deductions.forEach((l, i) => {
      const value = Number(l.value);
      if (!l.name.trim()) local[`deductions.${i}.name`] = "Write the name";
      else if (!l.value.trim() || !(value >= 0)) local[`deductions.${i}.value`] = "Enter the value";
      else if (l.kind === "percent" && value > 100) local[`deductions.${i}.value`] = "A percentage cannot be above 100";
      else d.push({ name: l.name.trim(), kind: l.kind, value });
    });
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ type: person.type, id: person.id, body: { basic: b, allowances: a, deductions: d, paidLeaves: leaves } }).unwrap();
      push("success", "Salary saved");
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  return (
    <AppModal
      title={`Salary of ${person.name}`}
      icon={BadgeIndianRupee}
      size="lg"
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void send()} loading={state.isLoading}>
            Save salary
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="sal-basic" label="Basic pay a month (₹)" error={errors.basic}>
          <Input id="sal-basic" type="number" min={0} step="0.01" value={basic} onChange={(e) => setBasic(e.target.value)} autoFocus />
        </Field>
        {/* Paid leaves and deductions only shape a slip: hidden while slips are paused (2026-12-07); what was saved is sent back as it was. */}
        {!SALARY_SLIPS_PAUSED && (
          <Field id="sal-leaves" label="Paid leaves a month" error={errors.paidLeaves}>
            <Input id="sal-leaves" type="number" min={0} max={31} value={paidLeaves} onChange={(e) => setPaidLeaves(e.target.value)} />
          </Field>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Allowances (added to the basic)</p>
        {allowances.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_8rem_auto] items-start gap-2">
            <Field id={`al-name-${i}`} label="Allowance name" hideLabel error={errors[`allowances.${i}.name`]}>
              <Input id={`al-name-${i}`} placeholder="House rent" value={l.name} maxLength={40} onChange={(e) => setAllowances((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            </Field>
            <Field id={`al-amount-${i}`} label="Allowance amount" hideLabel error={errors[`allowances.${i}.amount`]}>
              <Input id={`al-amount-${i}`} type="number" min={0} step="0.01" value={l.amount} onChange={(e) => setAllowances((all) => all.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            </Field>
            <Button variant="ghost" size="sm" aria-label={`Remove allowance ${i + 1}`} onClick={() => setAllowances((all) => all.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setAllowances((all) => [...all, { name: "", amount: "" }])}>
          <Plus className="size-4" aria-hidden />
          Add allowance
        </Button>
      </div>

      {!SALARY_SLIPS_PAUSED && (
      <div className="space-y-2">
        <p className="text-sm font-semibold">Deductions (taken off)</p>
        {deductions.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_9rem_7rem_auto] items-start gap-2">
            <Field id={`de-name-${i}`} label="Deduction name" hideLabel error={errors[`deductions.${i}.name`]}>
              <Input id={`de-name-${i}`} placeholder="Provident fund" value={l.name} maxLength={40} onChange={(e) => setDeductions((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            </Field>
            <Field id={`de-kind-${i}`} label="Deduction kind" hideLabel>
              <Select id={`de-kind-${i}`} value={l.kind} onChange={(v) => setDeductions((all) => all.map((x, j) => (j === i ? { ...x, kind: v as "amount" | "percent" } : x)))} options={[{ value: "amount", label: "Amount (₹)" }, { value: "percent", label: "% of basic" }]} />
            </Field>
            <Field id={`de-value-${i}`} label="Deduction value" hideLabel error={errors[`deductions.${i}.value`]}>
              <Input id={`de-value-${i}`} type="number" min={0} step="0.01" value={l.value} onChange={(e) => setDeductions((all) => all.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
            </Field>
            <Button variant="ghost" size="sm" aria-label={`Remove deduction ${i + 1}`} onClick={() => setDeductions((all) => all.filter((_, j) => j !== i))}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => setDeductions((all) => [...all, { name: "", kind: "percent", value: "" }])}>
          <Plus className="size-4" aria-hidden />
          Add deduction
        </Button>
      </div>
      )}
      <p className="flex justify-between rounded-xl bg-surface-muted px-4 py-2.5 text-sm font-semibold">
        <span>Salary a month</span>
        <span className="tabular-nums">{rupees((Number(basic) || 0) + allowances.reduce((t, l) => t + (Number(l.amount) || 0), 0))}</span>
      </p>
      <ModalError message={problem} />
    </AppModal>
  );
}
