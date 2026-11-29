import { useState, type ReactNode } from "react";
import { BadgePercent, Ban, IndianRupee, ListChecks, ListPlus, LogOut, Plus, Trash2, Undo2, type LucideIcon } from "lucide-react";
import { PAYMENT_MODES } from "../../constants/fees";
import {
  useCancelPaymentMutation,
  useCancelRefundMutation,
  useGiveRefundMutation,
  useRemoveDiscountMutation,
  useSaveDiscountMutation,
  useSaveOwnFeesMutation,
  useSetOptionalFeesMutation,
  useSettleFeesMutation,
  useTakePaymentMutation,
} from "../../redux/api/feesApi";
import type { AccountView, FeeAccount, FeePayment, FeeRefund, PaymentMode } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { feeNameChoices, fieldErrorsOf, rupees } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ComboBox } from "../ui/ComboBox";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Switch } from "../ui/Switch";
import { useToast } from "../ui/toast-context";

/** The windows of a student's fee account: take a payment, give a discount, write the student's own fees, cancel a receipt, settle, give back. */
interface Props {
  account: FeeAccount;
  view: AccountView;
  onClose: () => void;
}

/** The server's word about each box, or one line under the form. */
function useFormErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  return {
    errors,
    problem,
    setErrors,
    reset: () => {
      setErrors({});
      setProblem(null);
    },
    fail: (err: unknown) => {
      const server = fieldErrorsOf(err, getApiError);
      setErrors(server);
      setProblem(Object.keys(server).length > 0 ? null : (getApiError(err)?.message ?? "Could not save. Please try again."));
    },
  };
}

const amountProblem = (text: string) => {
  const n = Number(text);
  if (!(n > 0)) return "Enter an amount above 0";
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? "Use at most two decimals (paise)" : null;
};

function Shell({ title, icon, busy, tone, size, wide, onClose, save, saveLabel, extra, problem, children }: { title: string; icon: LucideIcon; busy: boolean; tone?: "danger"; size?: "md" | "lg"; wide?: boolean; onClose: () => void; save: () => void; saveLabel: string; extra?: ReactNode; problem: string | null; children: ReactNode }) {
  return (
    <AppModal
      title={title}
      icon={icon}
      tone={tone}
      size={size}
      wide={wide}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {extra}
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={save} loading={busy}>
            {saveLabel}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {children}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
      <ModalError message={problem} />
    </AppModal>
  );
}

const REFERENCE_LABEL: Record<PaymentMode, string> = { cash: "", upi: "UPI transaction number", cheque: "Cheque number", dd: "Demand draft number", card: "Card slip number", online: "Transaction number" };
const NEEDS_NUMBER: readonly PaymentMode[] = ["cheque", "dd"];

/** Amount, day and how it was paid: what a payment and money given back share. */
function MoneyFields({
  account,
  amount,
  setAmount,
  date,
  setDate,
  mode,
  setMode,
  reference,
  setReference,
  errors,
  amountLocked,
}: {
  account: FeeAccount;
  amount: string;
  setAmount: (v: string) => void;
  date: string;
  setDate: (v: string) => void;
  mode: PaymentMode;
  setMode: (v: PaymentMode) => void;
  reference: string;
  setReference: (v: string) => void;
  errors: Record<string, string>;
  amountLocked?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="pay-amount" label="Amount" error={errors.amount}>
        <Input id="pay-amount" type="number" inputMode="decimal" min={0} prefix="₹" value={amount} readOnly={amountLocked} aria-invalid={!!errors.amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field id="pay-date" label="Date" error={errors.paidOn}>
        <DateBox id="pay-date" label="Date" clearable={false} value={date} onChange={setDate} max={account.today} invalid={!!errors.paidOn} />
      </Field>
      <Field id="pay-mode" label="Paid by" error={errors.mode}>
        <Select id="pay-mode" value={mode} options={PAYMENT_MODES} onChange={(v) => setMode(v as PaymentMode)} />
      </Field>
      {mode !== "cash" && (
        <Field id="pay-reference" label={REFERENCE_LABEL[mode]} optional={!NEEDS_NUMBER.includes(mode)} error={errors.reference}>
          <Input id="pay-reference" value={reference} maxLength={60} autoComplete="off" aria-invalid={!!errors.reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
      )}
    </div>
  );
}

const moneyProblems = (amount: string, date: string, mode: PaymentMode, reference: string) => {
  const out: Record<string, string> = {};
  const wrong = amountProblem(amount);
  if (wrong) out.amount = wrong;
  if (!date) out.paidOn = "Choose the day";
  if (NEEDS_NUMBER.includes(mode) && !reference.trim()) out.reference = mode === "cheque" ? "Enter the cheque number" : "Enter the demand draft number";
  return out;
};

/** Money received: starts with what is due now (or `startAmount`), and goes to the oldest fee first. Saving it opens its receipt. */
export function PaymentDialog({ account, view, startAmount, onClose, onSaved }: Props & { startAmount?: number; onSaved: (receiptId: string) => void }) {
  const { totals, onceOffer } = account;
  const [amount, setAmount] = useState(String(startAmount ? Math.min(startAmount, totals.due) : totals.dueNow || totals.due));
  const [date, setDate] = useState(account.today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [once, setOnce] = useState(false);
  const form = useFormErrors();
  const [take, { isLoading }] = useTakePaymentMutation();
  const { push } = useToast();
  const offer = onceOffer && date && date <= onceOffer.lastDay ? onceOffer : null;
  const useOnce = !!offer && once;

  async function save() {
    form.reset();
    const local = moneyProblems(amount, date, mode, reference);
    if (!local.amount && !useOnce && Number(amount) > totals.due) local.amount = `The amount is more than the ${rupees(totals.due)} still to pay`;
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const res = await take({
        view,
        body: { amount: Number(amount), paidOn: date, mode, reference: mode === "cash" ? null : reference.trim() || null, note: note.trim() || null, once: useOnce || undefined, yearId: account.year.id },
      }).unwrap();
      push("success", "Payment saved");
      onSaved(res.data.receiptId);
    } catch (err) {
      form.fail(err);
    }
  }

  return (
    <Shell title={`Collect fee: ${account.student.name}`} icon={IndianRupee} busy={isLoading} size="lg" onClose={onClose} save={() => void save()} saveLabel="Save payment" problem={form.problem}>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-warning-soft px-3 py-2">
          <dt className="text-foreground-muted">To pay now</dt>
          <dd className="text-lg font-bold tabular-nums">{rupees(totals.dueNow)}</dd>
        </div>
        <div className="rounded-xl bg-surface-muted px-3 py-2">
          <dt className="text-foreground-muted">Still to pay in {account.year.name}</dt>
          <dd className="text-lg font-bold tabular-nums">{rupees(totals.due)}</dd>
        </div>
      </dl>
      {offer && (
        <Switch
          checked={once}
          onChange={(on) => {
            setOnce(on);
            setAmount(String(on ? offer.pay : totals.dueNow || totals.due));
          }}
        >
          {`Whole yearly fee at once: ${offer.percent}% off, pay ${rupees(offer.pay)}`}
        </Switch>
      )}
      <MoneyFields account={account} amount={amount} setAmount={setAmount} date={date} setDate={setDate} mode={mode} setMode={setMode} reference={reference} setReference={setReference} errors={form.errors} />
      <Field id="pay-note" label="Note" optional error={form.errors.note}>
        <Input id="pay-note" value={note} maxLength={200} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Shell>
  );
}

/** A discount of a percentage or an amount, with why it is given. */
export function DiscountDialog({ account, view, onClose }: Props) {
  const [mode, setMode] = useState<"percent" | "amount">(account.discount?.mode ?? "percent");
  const [value, setValue] = useState(account.discount ? String(account.discount.value) : "");
  const [reason, setReason] = useState(account.discount?.reason ?? "");
  const form = useFormErrors();
  const [save, saving] = useSaveDiscountMutation();
  const [remove, removing] = useRemoveDiscountMutation();
  const { push } = useToast();
  const busy = saving.isLoading || removing.isLoading;

  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    if (!(Number(value) > 0)) local.value = "Enter an amount above 0";
    else if (mode === "percent" && Number(value) > 100) local.value = "A percentage cannot be more than 100";
    if (reason.trim().length < 3) local.reason = "Say why the discount is given";
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ view, body: { mode, value: Number(value), reason: reason.trim() } }).unwrap();
      push("success", "Discount saved");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  async function drop() {
    form.reset();
    try {
      await remove({ view }).unwrap();
      push("success", "Discount removed");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }

  return (
    <Shell
      title={`Discount: ${account.student.name}`}
      icon={BadgePercent}
      busy={busy}
      onClose={onClose}
      save={() => void send()}
      saveLabel="Save discount"
      problem={form.problem}
      extra={
        account.discount ? (
          <Button variant="ghost" className="mr-auto text-danger" onClick={() => void drop()} disabled={busy}>
            Remove discount
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="discount-mode" label="Discount in">
          <Select
            id="discount-mode"
            value={mode}
            options={[
              { value: "percent", label: "Percent (%)" },
              { value: "amount", label: "Rupees (₹)" },
            ]}
            onChange={(v) => setMode(v as "percent" | "amount")}
          />
        </Field>
        <Field id="discount-value" label={mode === "percent" ? "Percent off" : "Amount off"} error={form.errors.value}>
          <Input id="discount-value" type="number" inputMode="decimal" min={0} prefix={mode === "percent" ? "%" : "₹"} value={value} aria-invalid={!!form.errors.value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
      <Field id="discount-reason" label="Reason" error={form.errors.reason}>
        <Input id="discount-reason" value={reason} maxLength={200} autoComplete="off" placeholder="Sibling, staff child..." aria-invalid={!!form.errors.reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Shell>
  );
}

type Draft = { key: string; id?: string; name: string; dueDate: string; amount: string; paid: number };

/** The columns of a fee's row (name, due date, amount, remove), the same for the headings and every row. */
const OWN_COLUMNS = "sm:grid-cols-[minmax(0,1fr)_11rem_10rem_2.5rem]";

/** The student's own list of fees: change amounts and dates, add a fee, remove one nothing is paid on. */
export function OwnFeesDialog({ account, view, onClose }: Props) {
  const [rows, setRows] = useState<Draft[]>(() => account.lines.map((l) => ({ key: l.id, id: l.id, name: l.name, dueDate: l.dueDate, amount: String(l.amount), paid: l.paid + l.off })));
  // The row added last: its name takes the cursor, so the names are offered at once.
  const [fresh, setFresh] = useState<string | null>(null);
  const known = [...account.lines.map((l) => l.name), ...account.optional.map((o) => o.name)];
  const form = useFormErrors();
  const [save, { isLoading }] = useSaveOwnFeesMutation();
  const { push } = useToast();
  const change = (key: string, patch: Partial<Draft>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    rows.forEach((r, i) => {
      if (!r.name.trim()) local[`lines.${i}.name`] = "Enter the name of the fee";
      if (!r.dueDate) local[`lines.${i}.dueDate`] = "Choose the due date";
      const wrong = amountProblem(r.amount);
      if (wrong) local[`lines.${i}.amount`] = wrong;
      else if (Number(r.amount) < r.paid) local[`lines.${i}.amount`] = `${rupees(r.paid)} is already paid on this fee`;
    });
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await save({ view, lines: rows.map((r) => ({ id: r.id, name: r.name.trim(), dueDate: r.dueDate, amount: Number(r.amount) })) }).unwrap();
      push("success", "Fees saved");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }

  return (
    <Shell title={`Fees of ${account.student.name}`} icon={ListPlus} busy={isLoading} size="lg" wide onClose={onClose} save={() => void send()} saveLabel="Save fees" problem={form.problem ?? form.errors.lines ?? null}>
      <div className="rounded-xl border border-border">
        <div aria-hidden className={cn("hidden gap-3 rounded-t-xl border-b border-border bg-surface-muted px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-foreground-muted sm:grid", OWN_COLUMNS)}>
          <span>Fee name</span>
          <span>Due date</span>
          <span>Amount</span>
        </div>
        <ul aria-label="Fees" className="divide-y divide-border">
          {rows.map((r, i) => {
            const error = form.errors[`lines.${i}.name`] ?? form.errors[`lines.${i}.dueDate`] ?? form.errors[`lines.${i}.amount`] ?? form.errors[`lines.${i}.id`];
            return (
              <li key={r.key} className="space-y-1.5 px-3 py-2.5">
                <div className={cn("grid items-center gap-2 sm:gap-3", OWN_COLUMNS)}>
                  <ComboBox
                    aria-label={`Fee name ${i + 1}`}
                    value={r.name}
                    onChange={(name) => change(r.key, { name })}
                    options={feeNameChoices(known, rows.filter((x) => x.key !== r.key).map((x) => x.name)).map((value) => ({ value }))}
                    addLabel={(text) => `Add “${text}”`}
                    placeholder="Search or type a fee name"
                    maxLength={60}
                    invalid={!!form.errors[`lines.${i}.name`]}
                    autoFocus={r.key === fresh}
                  />
                  <Field id={`own-date-${r.key}`} label={`Due date ${i + 1}`} hideLabel quiet>
                    <DateBox id={`own-date-${r.key}`} label={`Due date ${i + 1}`} compact value={r.dueDate} onChange={(dueDate) => change(r.key, { dueDate })} />
                  </Field>
                  <Input aria-label={`Amount ${i + 1}`} type="number" inputMode="decimal" min={0} prefix="₹" value={r.amount} onChange={(e) => change(r.key, { amount: e.target.value })} />
                  <Button type="button" variant="ghost" size="sm" className="size-10 justify-self-end px-0 text-danger hover:bg-danger-soft hover:text-danger" aria-label={`Remove fee ${i + 1}`} disabled={r.paid > 0} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
                {error && (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-border p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full border border-dashed border-primary/40! text-primary-deep hover:bg-primary-soft hover:text-primary-deep"
            onClick={() => {
              const key = `new-${Date.now()}-${rows.length}`;
              setRows((all) => [...all, { key, name: "", dueDate: account.today > account.year.startDate ? account.today : account.year.startDate, amount: "", paid: 0 }]);
              setFresh(key);
            }}
          >
            <Plus className="size-4" aria-hidden />
            Add fee
          </Button>
        </div>
      </div>
      <p className="flex items-center justify-between rounded-xl bg-primary-soft px-4 py-3">
        <span className="text-sm font-semibold">Total</span>
        <span className="text-xl font-bold tabular-nums text-primary-deep">{rupees(total)}</span>
      </p>
    </Shell>
  );
}

/** The class's fees only some students take (a uniform): tick what this one takes. */
export function OptionalDialog({ account, view, onClose }: Props) {
  const [picked, setPicked] = useState(() => account.optional.filter((o) => o.chosen).map((o) => o.itemId));
  const form = useFormErrors();
  const [save, { isLoading }] = useSetOptionalFeesMutation();
  const { push } = useToast();
  async function send() {
    form.reset();
    try {
      await save({ view, itemIds: picked }).unwrap();
      push("success", "Fees saved");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Optional fees: ${account.student.name}`} icon={ListChecks} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Save" problem={form.problem ?? form.errors.itemIds ?? null}>
      <ul aria-label="Optional fees" className="space-y-2">
        {account.optional.map((o) => (
          <li key={o.itemId}>
            <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-sm", picked.includes(o.itemId) && "border-primary/40! bg-primary-soft")}>
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-primary)]"
                aria-label={o.name}
                checked={picked.includes(o.itemId)}
                disabled={o.locked}
                onChange={() => setPicked((p) => (p.includes(o.itemId) ? p.filter((x) => x !== o.itemId) : [...p, o.itemId]))}
              />
              <span className="font-semibold">{o.name}</span>
              {o.dueDate && <span className="text-foreground-muted">{formatDay(o.dueDate)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{rupees(o.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

/** A receipt or a return cancelled: why, and it stays on the record. */
export function CancelDialog({ view, onClose, payment, refund }: Omit<Props, "account"> & { payment?: FeePayment; refund?: FeeRefund }) {
  const [reason, setReason] = useState("");
  const form = useFormErrors();
  const [cancelReceipt, receiptState] = useCancelPaymentMutation();
  const [cancelReturn, returnState] = useCancelRefundMutation();
  const { push } = useToast();
  const what = payment ? `receipt ${payment.number}` : `the return of ${rupees(refund!.amount)}`;
  async function send() {
    form.reset();
    if (reason.trim().length < 3) return form.setErrors({ reason: "Say why it is cancelled" });
    try {
      if (payment) await cancelReceipt({ view, paymentId: payment.id, reason: reason.trim() }).unwrap();
      else await cancelReturn({ view, refundId: refund!.id, reason: reason.trim() }).unwrap();
      push("success", payment ? "Receipt cancelled" : "Cancelled");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Cancel ${what}?`} icon={Ban} tone="danger" busy={receiptState.isLoading || returnState.isLoading} onClose={onClose} save={() => void send()} saveLabel={payment ? "Cancel receipt" : "Cancel return"} problem={form.problem}>
      {payment && <p className="text-sm">{rupees(payment.amount)} becomes due again. The receipt stays, marked cancelled.</p>}
      <Field id="cancel-reason" label="Reason" error={form.errors.reason}>
        <Input id="cancel-reason" value={reason} maxLength={200} autoComplete="off" aria-invalid={!!form.errors.reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Shell>
  );
}

/** The final fee of a student who left: the school decides it; what is paid stays and the rest is due. */
export function SettleDialog({ account, view, onClose }: Props) {
  const [total, setTotal] = useState(String(account.totals.total));
  const [note, setNote] = useState("");
  const form = useFormErrors();
  const [settle, { isLoading }] = useSettleFeesMutation();
  const { push } = useToast();
  const left = Number(total) - account.totals.paid;
  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    if (total.trim() === "" || !(Number(total) >= 0)) local.total = "Enter the total fee";
    else if (Number(total) < account.totals.paid) local.total = `The total cannot be less than the ${rupees(account.totals.paid)} already paid`;
    if (note.trim().length < 3) local.note = "Say why";
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await settle({ view, total: Number(total), note: note.trim(), yearId: account.year.id }).unwrap();
      push("success", "Final fees saved");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Final fees: ${account.student.name}`} icon={LogOut} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Save final fees" problem={form.problem}>
      <p className="text-sm">
        Already paid <strong className="tabular-nums">{rupees(account.totals.paid)}</strong>
        {left >= 0 && total.trim() !== "" && (
          <>
            , still to pay <strong className="tabular-nums">{rupees(left)}</strong>
          </>
        )}
      </p>
      <Field id="settle-total" label="Total fee to take" error={form.errors.total}>
        <Input id="settle-total" type="number" inputMode="decimal" min={0} prefix="₹" value={total} aria-invalid={!!form.errors.total} onChange={(e) => setTotal(e.target.value)} />
      </Field>
      <Field id="settle-note" label="Note" error={form.errors.note}>
        <Input id="settle-note" value={note} maxLength={200} autoComplete="off" placeholder="Left in July" aria-invalid={!!form.errors.note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Shell>
  );
}

/** Money given back to the family (caution money, money paid in advance). */
export function RefundDialog({ account, view, onClose }: Props) {
  const free = account.totals.paid - account.totals.refunded;
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(account.today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const form = useFormErrors();
  const [give, { isLoading }] = useGiveRefundMutation();
  const { push } = useToast();
  async function send() {
    form.reset();
    const local = moneyProblems(amount, date, mode, reference);
    if (!local.amount && Number(amount) > free) local.amount = `Only ${rupees(free)} of the paid money can be given back`;
    if (note.trim().length < 3) local.note = "Say what is given back";
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await give({ view, body: { amount: Number(amount), paidOn: date, mode, reference: mode === "cash" ? null : reference.trim() || null, note: note.trim(), yearId: account.year.id } }).unwrap();
      push("success", "Saved");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Give money back: ${account.student.name}`} icon={Undo2} busy={isLoading} size="lg" onClose={onClose} save={() => void send()} saveLabel="Save" problem={form.problem}>
      <MoneyFields account={account} amount={amount} setAmount={setAmount} date={date} setDate={setDate} mode={mode} setMode={setMode} reference={reference} setReference={setReference} errors={form.errors} />
      <Field id="refund-note" label="What is given back" error={form.errors.note}>
        <Input id="refund-note" value={note} maxLength={200} autoComplete="off" placeholder="Caution money" aria-invalid={!!form.errors.note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Shell>
  );
}
