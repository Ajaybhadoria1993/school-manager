import { useState, type ReactNode } from "react";
import { BadgePercent, Ban, CircleCheck, RotateCcw, IndianRupee, ListChecks, ListPlus, Lock, LogOut, Plus, Trash2, Undo2, type LucideIcon } from "lucide-react";
import { CLEARED_LATER, modeLabel, PAYMENT_MODES, waitingIn } from "../../constants/fees";
import { canOnSchool } from "../../utils/permissions";
import { useAppSelector } from "../../redux/hooks";
import {
  useBouncePaymentMutation,
  useCancelPaymentMutation,
  useClearPaymentMutation,
  useWaiveFineMutation,
  useCancelRefundMutation,
  useGiveRefundMutation,
  useRemoveDiscountMutation,
  useSaveDiscountMutation,
  useSaveOwnFeesMutation,
  useSetOptionalFeesMutation,
  useSettleFeesMutation,
  useTakePaymentMutation,
} from "../../redux/api/feesApi";
import type { AccountView, DiscountOn, FeeAccount, FeeLine, FeePayment, FeeRefund, PaymentMode } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { concessionPlan, daysLate, feeNameChoices, fitsRupees, fieldErrorsOf, lateFeeFor, newPaymentKey, payNowRows, perDayRate, rupees, whereMoneyGoes } from "../../utils/fees";
import { cn } from "../../utils/helpers";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { StudentTags } from "../students/StudentTags";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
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

function Shell({ title, studentId, icon, busy, tone, size, wide, onClose, save, saveLabel, saveDisabled, extra, problem, children }: { title: string; /** Whose fees: their tags (RTE, BPL, Hosteler, Tuition) stand beside the name in the title. */ studentId?: string; icon: LucideIcon; busy: boolean; tone?: "danger"; size?: "md" | "lg"; wide?: boolean; onClose: () => void; save: () => void; saveLabel: string; saveDisabled?: boolean; extra?: ReactNode; problem: string | null; children: ReactNode }) {
  return (
    <AppModal
      title={title}
      beside={studentId && <StudentTags id={studentId} className="ml-0" />}
      icon={icon}
      tone={tone}
      size={size}
      wide={wide}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {extra}
          <CancelButton onClose={onClose} disabled={busy} />
          <Button variant={tone === "danger" ? "danger" : "primary"} onClick={save} loading={busy} disabled={saveDisabled}>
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
          if (!saveDisabled) save();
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
  // Only the school admin and the principal may write an earlier day; for everyone else the day is today.
  const anyDay = useAppSelector((s) => canOnSchool(s.auth.user, "fees.backdate"));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="pay-amount" label="Amount" error={errors.amount}>
        <Input id="pay-amount" type="number" inputMode="decimal" min={0} prefix="₹" value={amount} readOnly={amountLocked} aria-invalid={!!errors.amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field id="pay-date" label="Date" error={errors.paidOn}>
        {anyDay ? (
          <DateBox id="pay-date" label="Date" clearable={false} value={date} onChange={setDate} max={account.today} invalid={!!errors.paidOn} />
        ) : (
          <Input id="pay-date" value={`Today, ${formatDay(account.today)}`} readOnly aria-invalid={!!errors.paidOn} />
        )}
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

const LATE_FEE_ID = "late-fee";
const lateFineName = (fee: string) => `Late fine: ${fee}`;
const paise = (n: number) => Math.round(n * 100);

const moneyProblems = (amount: string, date: string, mode: PaymentMode, reference: string) => {
  const out: Record<string, string> = {};
  const wrong = amountProblem(amount);
  if (wrong) out.amount = wrong;
  if (!date) out.paidOn = "Choose the day";
  if (NEEDS_NUMBER.includes(mode) && !reference.trim()) out.reference = mode === "cheque" ? "Enter the cheque number" : "Enter the demand draft number";
  return out;
};

/** Money received: starts with what is due now (or `startAmount`), and goes to the oldest fee first. Saving it opens its receipt. */
export function PaymentDialog({ account, view, startAmount, askShort = true, onClose, onSaved }: Props & { startAmount?: number; /** False for a student who is leaving: there is no next year to carry a short last fee into. */ askShort?: boolean; onSaved: (receiptId: string) => void }) {
  const { totals: accountTotals, onceOffer } = account;
  const [amount, setAmount] = useState(accountTotals.due > 0 ? String(startAmount ? Math.min(startAmount, accountTotals.due) : accountTotals.dueNow || accountTotals.due) : "");
  const [date, setDate] = useState(account.today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [once, setOnce] = useState(false);
  // The same payment sent again (the network failed and Save is pressed again) must not make a second receipt.
  const [key] = useState(newPaymentKey);
  const form = useFormErrors();
  const [take, { isLoading }] = useTakePaymentMutation();
  const { push } = useToast();
  const offer = onceOffer && date && date <= onceOffer.lastDay ? onceOffer : null;
  const useOnce = !!offer && once;
  // 2026-12-22 (owner): an optional late fee on one fee, added with this payment. Days late x the amount for a day gives it; her own amount may replace that.
  const [lateOn, setLateOn] = useState(false);
  const [lateFor, setLateFor] = useState("");
  // It starts from the school's own late-fine rule (an amount for each day, after its days of grace); she may clear it and write her own.
  const [perDay, setPerDay] = useState(() => perDayRate(account.lateFine));
  const grace = account.lateFine?.graceDays ?? 0;
  const [lateAmount, setLateAmount] = useState("");
  const fined = new Set(account.lines.filter((l) => l.kind === "fine").map((l) => l.name));
  const letGo = new Set(account.waivedFines.map((w) => w.lineId));
  const lateChoices = account.lines.filter((l) => l.kind !== "fine" && l.due > 0 && l.dueDate < date && !letGo.has(l.id) && !fined.has(lateFineName(l.name)));
  const lateLine: FeeLine | undefined = lateChoices.find((l) => l.id === lateFor) ?? lateChoices[0];
  const lateDays = lateLine ? daysLate(lateLine.dueDate, date) : 0;
  const lateFee = lateOn && lateLine && Number(lateAmount) > 0 ? Number(lateAmount) : 0;
  // The late fee is its own fee right after its instalment: the table below and the amount count it.
  const lateAt = lateFee > 0 && lateLine ? account.lines.findIndex((l) => l.id === lateLine.id) : -1;
  const lines: FeeLine[] =
    lateAt < 0 || !lateLine
      ? account.lines
      : [...account.lines.slice(0, lateAt + 1), { id: LATE_FEE_ID, kind: "fine", name: lateFineName(lateLine.name), dueDate: lateLine.dueDate, amount: lateFee, discount: 0, off: 0, net: lateFee, paid: 0, due: lateFee, status: "late", optional: false, addedBy: null }, ...account.lines.slice(lateAt + 1)];
  const totals = { ...accountTotals, due: (paise(accountTotals.due) + paise(lateFee)) / 100, dueNow: (paise(accountTotals.dueNow) + paise(lateFee)) / 100 };
  // The payment grows and shrinks with the late fee, so what she typed for the fees stays as it was.
  function setFee(text: string) {
    const before = Number(lateAmount) > 0 ? Number(lateAmount) : 0;
    const next = Number(text) > 0 ? Number(text) : 0;
    setLateAmount(text);
    if (next !== before) setAmount(String((paise(Number(amount) || 0) + paise(next) - paise(before)) / 100));
  }
  const countFee = (line: FeeLine | undefined, day: string, each: string) => {
    if (!line || !(Number(each) > 0)) return;
    const fee = lateFeeFor(Math.max(0, daysLate(line.dueDate, day) - grace), Number(each));
    setFee(fee > 0 ? String(fee) : "");
  };
  const nowRows = payNowRows(account.lines);
  // Where the amount typed goes, as the server will put it (not for the yearly fee at once, which the server splits with its discount).
  const paying = Number(amount);
  // A cheque or a demand draft puts nothing on the fees until it is cleared, and what one waiting covers cannot be taken twice.
  const waits = CLEARED_LATER.includes(mode);
  const room = Math.max(0, (Math.round(totals.due * 100) - Math.round(totals.pending * 100) - (useOnce && offer ? Math.round(offer.off * 100) : 0)) / 100);
  // More than is owed: kept as the student's advance (2026-12-07, owner). Never refused (2026-12-27, owner): Save asks first, with a tick.
  const over = paying > room ? (Math.round(paying * 100) - Math.round(room * 100)) / 100 : 0;
  const goes = !useOnce && !waits && paying > 0 ? whereMoneyGoes(lines, Math.min(paying, totals.due)) : [];
  // 2026-12-22 (owner): a payment that leaves part of the year's LAST fee unpaid is asked about first; the rest goes to next year as the earlier year's fee.
  const lastOwing = lines.filter((l) => l.due > 0 && l.id !== LATE_FEE_ID).at(-1);
  const closing = goes.find((g) => g.id === lastOwing?.id);
  // Only a last fee whose day has come: one still to come that is paid in part is just a part payment (it is asked on its own day).
  const shortLeft = askShort && closing && lastOwing?.status !== "upcoming" && closing.after > 0 && over === 0 ? closing.after : 0;
  const [asking, setAsking] = useState(false);
  const [understood, setUnderstood] = useState(false);

  async function save(confirmed = false) {
    form.reset();
    const local = moneyProblems(amount, date, mode, reference);
    if (lateOn && lateLine && !(Number(lateAmount) > 0)) local.lateFee = "Enter an amount above 0";
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    if ((shortLeft > 0 || over > 0) && !confirmed) {
      setAsking(true);
      return;
    }
    try {
      const res = await take({
        view,
        body: { amount: Number(amount), paidOn: date, mode, reference: mode === "cash" ? null : reference.trim() || null, note: note.trim() || null, once: useOnce || undefined, yearId: account.year.id, key, advance: over > 0 || undefined, lateFee: lateFee > 0 && lateLine ? { lineId: lateLine.id, amount: lateFee } : undefined },
      }).unwrap();
      push("success", "Payment saved");
      onSaved(res.data.receiptId);
    } catch (err) {
      // A box the server refused is on the payment window, not on the question: go back to it.
      if (Object.keys(fieldErrorsOf(err, getApiError)).length > 0) setAsking(false);
      form.fail(err);
    }
  }

  const closeAsk = () => {
    setAsking(false);
    setUnderstood(false);
  };

  // 2026-12-27 (owner): the money over what is owed is kept as advance. Fees added in this session are paid from it first; what is left
  // goes into the next session's fees when it starts.
  if (asking && over > 0) {
    return (
      <Shell title="Extra money kept as advance" icon={IndianRupee} busy={isLoading} onClose={closeAsk} save={() => void save(true)} saveLabel="Save payment" saveDisabled={!understood} problem={form.problem}>
        <p className="text-sm">
          {`This payment of ${rupees(paying)} is ${rupees(over)} more than the ${rupees(room)} still to pay${totals.pending > 0 ? ` (${rupees(totals.pending)} is by a ${waitingIn(account.payments)} not cleared yet)` : ""}. The ${rupees(over)} stays with the school as advance.`}
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{`Till ${formatDay(account.year.endDate)}: any fee added in ${account.year.name}, such as an activity fee, is paid from it first.`}</li>
          <li>{`From ${formatDay(addDays(account.year.endDate, 1))}, when the new session starts: what is left goes into next year's fees.`}</li>
        </ul>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-primary" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          {`Keep ${rupees(over)} as advance`}
        </label>
      </Shell>
    );
  }

  if (asking && closing) {
    return (
      <Shell
        title="Last fee not paid in full"
        icon={IndianRupee}
        busy={isLoading}
        onClose={closeAsk}
        save={() => void save(true)}
        saveLabel="Save payment"
        saveDisabled={!understood}
        problem={form.problem}
      >
        <p className="text-sm">{`${rupees(shortLeft)} of ${closing.name} is left when this payment is taken. It stays on ${account.year.name} and is added to the fees of next year as the earlier year's fee.`}</p>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-primary" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          {`Ask the ${rupees(shortLeft)} in next year's fees`}
        </label>
      </Shell>
    );
  }

  return (
    <Shell title={`Collect fee: ${account.student.name}`} studentId={account.student.id} icon={IndianRupee} busy={isLoading} size="lg" onClose={onClose} save={() => void save()} saveLabel="Save payment" problem={form.problem}>
      {/* 2026-12-07, owner: what the fee is, what is paid, what is left, and what is to be paid now, fee by fee. */}
      <dl aria-label="Fees so far" className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-xl bg-surface-muted px-3 py-2">
          <dt className="text-foreground-muted">Total fee</dt>
          <dd className="text-lg font-bold tabular-nums">{rupees(totals.total)}</dd>
        </div>
        <div className="rounded-xl bg-success-soft px-3 py-2">
          <dt className="text-foreground-muted">Paid so far</dt>
          <dd className="text-lg font-bold text-success tabular-nums">{rupees(totals.paid)}</dd>
        </div>
        <div className="rounded-xl bg-surface-muted px-3 py-2">
          <dt className="text-foreground-muted">Still to pay</dt>
          <dd className="text-lg font-bold tabular-nums">{rupees(totals.due)}</dd>
        </div>
        <div className="rounded-xl bg-warning-soft px-3 py-2">
          <dt className="text-foreground-muted">To pay now</dt>
          <dd className="text-lg font-bold tabular-nums">{rupees(totals.dueNow)}</dd>
        </div>
      </dl>
      {nowRows.length > 0 && (
        <ul aria-label="What is to be paid now" className="divide-y divide-surface-muted rounded-xl border border-border text-sm">
          {nowRows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2">
              <span>
                <span className="font-semibold">{r.label}</span>
                {r.lines.map((l) => (
                  <span key={l.id} className="block text-xs text-foreground-muted">
                    {`${r.lines.length > 1 ? `${l.name}: ${rupees(l.due)}, ` : ""}due on ${formatDay(l.dueDate)}${l.paid > 0 ? ` (${rupees(l.paid)} paid of ${rupees(l.net)})` : ""}${l.status === "late" ? ", late" : ""}`}
                  </span>
                ))}
              </span>
              <span className="font-bold tabular-nums">{rupees(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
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
      <MoneyFields
        account={account}
        amount={amount}
        setAmount={setAmount}
        date={date}
        setDate={(day) => {
          setDate(day);
          if (lateOn) countFee(lateLine, day, perDay);
        }}
        mode={mode}
        setMode={setMode}
        reference={reference}
        setReference={setReference}
        errors={form.errors}
      />
      {lateChoices.length > 0 && (
        <Switch
          checked={lateOn}
          onChange={(on) => {
            setLateOn(on);
            if (on) countFee(lateLine, date, perDay);
            else setFee("");
          }}
        >
          Add late fee
        </Switch>
      )}
      {lateOn && lateLine && (
        <div className="space-y-2 rounded-xl border border-border px-3 py-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="late-for" label="Late fee for" quiet>
              <Select
                id="late-for"
                value={lateLine.id}
                options={lateChoices.map((l) => ({ value: l.id, label: l.name }))}
                onChange={(id) => {
                  setLateFor(id);
                  countFee(lateChoices.find((l) => l.id === id), date, perDay);
                }}
              />
            </Field>
            <Field id="late-per" label="Per day" quiet>
              <Input
                id="late-per"
                type="number"
                inputMode="decimal"
                min={0}
                prefix="₹"
                value={perDay}
                onChange={(e) => {
                  setPerDay(e.target.value);
                  countFee(lateLine, date, e.target.value);
                }}
              />
            </Field>
            <Field id="late-fee" label="Late fee" quiet error={form.errors.lateFee ?? form.errors["lateFee.amount"] ?? form.errors["lateFee.lineId"]}>
              <Input id="late-fee" type="number" inputMode="decimal" min={0} prefix="₹" value={lateAmount} aria-invalid={!!(form.errors.lateFee ?? form.errors["lateFee.amount"])} onChange={(e) => setFee(e.target.value)} />
            </Field>
          </div>
          <p className="text-xs text-foreground-muted">{lateDays > 0 ? `${lateDays} ${lateDays === 1 ? "day" : "days"} late${grace > 0 ? `, ${grace} ${grace === 1 ? "day" : "days"} of grace` : ""}` : "Not late on this day"}</p>
        </div>
      )}
      {waits && paying > 0 && <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm">{`Counted when you mark the ${mode === "dd" ? "demand draft" : "cheque"} cleared. Until then the fees stay due.`}</p>}
      {(goes.length > 0 || (over > 0 && !waits)) && (
        <section aria-label="After this payment" className="space-y-2 rounded-xl bg-primary-soft/60 px-3 py-2.5 text-sm">
          {/* 2026-12-22 (owner): each fee with what it is, what was paid on it before, what this payment puts on it and what is left. */}
          <table className="w-full text-left">
            <thead className="text-xs text-foreground-muted">
              <tr>
                <th className="pb-1 font-medium">Fee</th>
                <th className="pb-1 text-right font-medium">Amount</th>
                <th className="pb-1 text-right font-medium">Paid earlier</th>
                <th className="pb-1 text-right font-medium">Paying now</th>
                <th className="pb-1 text-right font-medium">Left</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {goes.map((g) => {
                const fee = lines.find((l) => l.id === g.id);
                return (
                  <tr key={g.id}>
                    <td className="py-0.5 pr-2">{g.name}</td>
                    <td className="py-0.5 text-right">{rupees(fee?.net ?? g.before)}</td>
                    <td className="py-0.5 text-right">{rupees(fee?.paid ?? 0)}</td>
                    <td className="py-0.5 text-right font-semibold">{rupees(g.amount)}</td>
                    <td className={cn("py-0.5 text-right font-semibold", g.after === 0 && "text-success")}>{rupees(g.after)}</td>
                  </tr>
                );
              })}
              {over > 0 && (
                <tr>
                  <td className="py-0.5 pr-2" colSpan={3}>
                    Kept as advance
                  </td>
                  <td className="py-0.5 text-right font-semibold">{rupees(over)}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
          <p className="border-t border-primary/15 pt-2 font-bold">{`Still to pay after this: ${rupees(Math.max(0, (Math.round(totals.due * 100) - Math.round(paying * 100)) / 100))}`}</p>
          {paying < totals.dueNow && <p className="text-xs text-foreground-secondary">{`${rupees((Math.round(totals.dueNow * 100) - Math.round(paying * 100)) / 100)} of what is due now stays due. It is asked again with the next instalment.`}</p>}
        </section>
      )}
      <Field id="pay-note" label="Note" optional error={form.errors.note}>
        <Input id="pay-note" value={note} maxLength={200} autoComplete="off" onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Shell>
  );
}

/**
 * A concession (2026-12-27, owner: "fee concession: % ya amount, kis fee mein (Tuition, Activity, Exam...) ya overall; utna fees mein kam ho jaye"):
 * a percent, the same on every fee ticked, or rupees on each fee ticked, with why it is given. The window shows each fee chosen as it will be
 * asked. Also the Sibling and Staff buttons, with the reason written.
 */
export function DiscountDialog({ account, view, onClose, onSaved, reason: suggested }: Props & { reason?: string; /** Saved or removed (not Cancel). */ onSaved?: () => void }) {
  const heads = account.concessionHeads ?? [];
  const given = account.discount;
  // An older discount (no fees named) was on the yearly fee: its fees are ticked, an amount on the first of them.
  const startParts = (): Record<string, string> => {
    if (!given) return {};
    if (given.parts && given.parts.length > 0) return Object.fromEntries(given.parts.map((p) => [p.key, given.mode === "amount" ? String(p.value) : ""]));
    const yearly = heads.filter((h) => h.kind === "yearly");
    const on = yearly.length > 0 ? yearly : heads;
    return Object.fromEntries(on.map((h, i) => [h.key, given.mode === "amount" && i === 0 ? String(given.value) : ""]));
  };
  const [mode, setMode] = useState<"percent" | "amount">(given?.mode ?? "percent");
  const [percent, setPercent] = useState(given?.mode === "percent" ? String(given.value) : "");
  const [picked, setPicked] = useState<Record<string, string>>(startParts);
  const [on, setOn] = useState<DiscountOn>(given?.on ?? "left");
  const [reason, setReason] = useState(given?.reason ?? suggested ?? "");
  const form = useFormErrors();
  const [save, saving] = useSaveDiscountMutation();
  const [remove, removing] = useRemoveDiscountMutation();
  const { push } = useToast();
  const busy = saving.isLoading || removing.isLoading;

  const keys = heads.filter((h) => h.key in picked).map((h) => h.key);
  const all = heads.length > 0 && keys.length === heads.length;
  const plan = concessionPlan(account.lines, heads, { mode, percent: Number(percent), on, parts: keys.map((key) => ({ key, value: Number(picked[key]) })) });
  const asksOn = mode === "percent" && plan.yearlyPaid > 0 && keys.some((k) => k.startsWith("yearly:"));
  const tick = (key: string, yes: boolean) =>
    setPicked((now) => {
      const next = { ...now };
      if (yes) next[key] = next[key] ?? "";
      else delete next[key];
      return next;
    });
  const tickAll = (yes: boolean) => setPicked(yes ? Object.fromEntries(heads.map((h) => [h.key, picked[h.key] ?? ""])) : {});

  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    if (keys.length === 0) local.parts = "Choose the fees the concession is on";
    if (mode === "percent") {
      if (!(Number(percent) > 0)) local.value = "Enter a percentage above 0";
      else if (Number(percent) > 100) local.value = "A percentage cannot be more than 100";
    } else {
      keys.forEach((key, i) => {
        if (!(Number(picked[key]) > 0)) local[`parts.${i}.value`] = "Enter an amount above 0";
      });
    }
    if (reason.trim().length < 3) local.reason = "Say why the concession is given";
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    const parts = keys.map((key) => (mode === "amount" ? { key, value: Number(picked[key]) } : { key }));
    const value = mode === "percent" ? Number(percent) : keys.reduce((s, k) => s + Math.round(Number(picked[k]) * 100), 0) / 100;
    try {
      await save({ view, body: { mode, value, on: asksOn ? on : "total", reason: reason.trim(), parts } }).unwrap();
      push("success", "Concession saved");
      onSaved?.();
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  async function drop() {
    form.reset();
    try {
      await remove({ view }).unwrap();
      push("success", "Concession removed");
      onSaved?.();
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }

  const tooMuch = plan.yearlyTooMuch || [...plan.asked.values()].some((a) => a.tooMuch);
  return (
    <Shell
      title={`Concession: ${account.student.name}`} studentId={account.student.id}
      icon={BadgePercent}
      busy={busy}
      wide
      onClose={onClose}
      save={() => void send()}
      saveLabel="Save concession"
      problem={form.problem}
      extra={
        given ? (
          <Button variant="ghost" className="mr-auto text-danger" onClick={() => void drop()} disabled={busy}>
            Remove concession
          </Button>
        ) : undefined
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="discount-mode" label="Concession in">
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
        {mode === "percent" && (
          <Field id="discount-value" label="Percent off" error={form.errors.value}>
            <Input id="discount-value" type="number" inputMode="decimal" min={0} max={100} prefix="%" value={percent} aria-invalid={!!form.errors.value} onChange={(e) => setPercent(e.target.value)} />
          </Field>
        )}
      </div>

      <fieldset aria-label="Fees the concession is on" className="space-y-2">
        <legend className="mb-1.5 text-sm font-semibold text-foreground">On which fees</legend>
        {heads.length === 0 ? (
          <p className="text-sm text-foreground-muted">This student has no fees yet.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            <li>
              <label className={cn("flex cursor-pointer items-center gap-3 px-3.5 py-2.5", all ? "bg-primary-soft/60" : "hover:bg-surface-muted")}>
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={all} onChange={(e) => tickAll(e.target.checked)} />
                <span className="text-sm font-bold text-foreground">Overall (all fees)</span>
              </label>
            </li>
            {heads.map((h) => {
              const i = keys.indexOf(h.key);
              const chosen = i >= 0;
              const got = plan.asked.get(h.key);
              const error = chosen ? form.errors[`parts.${i}.value`] : undefined;
              return (
                <li key={h.key} aria-label={h.name} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5", chosen && "bg-primary-soft/30")}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={chosen} onChange={(e) => tick(h.key, e.target.checked)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">{h.name}</span>
                      <span className="block text-xs text-foreground-muted">{h.kind === "yearly" ? `${rupees(h.amount)} a year` : rupees(h.amount)}</span>
                    </span>
                  </label>
                  {chosen && mode === "amount" && (
                    <div className="w-36">
                      <Input
                        id={`concession-${h.key}`}
                        aria-label={`Concession on ${h.name}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        prefix="₹"
                        value={picked[h.key] ?? ""}
                        aria-invalid={!!error || !!got?.tooMuch}
                        onChange={(e) => fitsRupees(e.target.value) && setPicked((now) => ({ ...now, [h.key]: e.target.value }))}
                      />
                    </div>
                  )}
                  {chosen && got && got.asked > 0 && <span className="w-24 text-right text-sm font-bold tabular-nums text-success">{`- ${rupees(got.asked)}`}</span>}
                  {(error || got?.tooMuch) && <p className="w-full text-xs font-semibold text-danger">{error ?? `More than is left to pay of ${h.name}`}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {form.errors.parts && <p className="text-xs font-semibold text-danger">{form.errors.parts}</p>}
      </fieldset>

      {asksOn && (
        <Field id="discount-on" label="Percent of the yearly fee">
          <ChipPicker
            label="Percent of the yearly fee"
            value={on}
            onChange={(v) => setOn(v as DiscountOn)}
            options={[
              { value: "left", label: `What is left: ${rupees(plan.yearlyLeft)}` },
              { value: "total", label: `Whole yearly fee: ${rupees(plan.yearlyWhole)}` },
            ]}
          />
        </Field>
      )}
      <Field id="discount-reason" label="Reason" error={form.errors.reason}>
        <Input id="discount-reason" value={reason} maxLength={200} autoComplete="off" placeholder="Sibling, staff child, RTE..." aria-invalid={!!form.errors.reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {keys.length > 0 && (
        <section aria-label="After the concession" className="space-y-3 rounded-xl bg-primary-soft/60 p-3 text-sm">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
            {[
              ["Fees chosen", rupees(plan.whole)],
              ["Paid", rupees(plan.paid)],
              ["Left to pay", rupees(plan.left)],
              ["Concession", plan.off > 0 ? `- ${rupees(plan.off)}` : rupees(0)],
              ["Left after concession", rupees(plan.after)],
            ].map(([label, figure]) => (
              <div key={label}>
                <dt className="text-xs font-semibold text-foreground-muted">{label}</dt>
                <dd className="font-bold tabular-nums">{figure}</dd>
              </div>
            ))}
          </dl>
          {plan.rows.length > 0 && (
            <ul aria-label="Fees left" className="divide-y divide-primary/10 border-t border-primary/15">
              {plan.rows.map((r) => (
                <li key={r.id} aria-label={r.name} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5">
                  <span>
                    <span className="font-semibold">{r.name}</span>
                    <span className="ml-2 text-xs text-foreground-muted">{formatDay(r.dueDate)}</span>
                  </span>
                  <span className="tabular-nums">{r.off > 0 ? `${rupees(r.left)} - ${rupees(r.off)} = ${rupees(r.after)}` : rupees(r.left)}</span>
                </li>
              ))}
            </ul>
          )}
          {plan.yearlyTooMuch && <p className="font-semibold text-danger">{`The concession on the yearly fee cannot be more than the ${rupees(plan.yearlyLeft)} still to pay`}</p>}
          {tooMuch && !plan.yearlyTooMuch && <p className="font-semibold text-danger">A fee gets more concession than is left to pay of it.</p>}
        </section>
      )}
    </Shell>
  );
}

type Draft = { key: string; id?: string; name: string; dueDate: string; amount: string; paid: number };

/** The columns of a fee's row (name, due date, amount, remove), the same for the headings and every row. */
const OWN_COLUMNS = "sm:grid-cols-[minmax(0,1fr)_11rem_10rem_2.5rem]";

/**
 * The student's own list of fees: change a fee nothing is paid on, add a fee, remove one nothing is paid on. A fee with money on it, even part
 * paid, is locked (2026-12-07, owner): it is shown, not edited, and the server refuses a change to it.
 */
export function OwnFeesDialog({ account, view, onClose, onUseClassFees }: Props & { onUseClassFees?: () => void }) {
  // A late fine and the bus fee are the software's: not written here (the server keeps them as they are).
  const [rows, setRows] = useState<Draft[]>(() =>
    account.lines.filter((l) => l.kind !== "fine" && l.kind !== "bus" && l.kind !== "previous").map((l) => ({ key: l.id, id: l.id, name: l.name, dueDate: l.dueDate, amount: String(l.amount), paid: l.paid + l.off }))
  );
  // The row added last: its name takes the cursor, so the names are offered at once.
  const [fresh, setFresh] = useState<string | null>(null);
  // A late fine and the bus fee are not names to pick: the software writes those.
  const known = [...account.lines.filter((l) => l.kind !== "fine" && l.kind !== "bus" && l.kind !== "previous").map((l) => l.name), ...account.optional.map((o) => o.name)];
  const form = useFormErrors();
  const [save, { isLoading }] = useSaveOwnFeesMutation();
  const { push } = useToast();
  const change = (key: string, patch: Partial<Draft>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  // 2026-12-27 (owner): before Save, how much of the fees the advance pays at once (the server puts the advance on unpaid fees by itself).
  const ownBefore = account.lines.filter((l) => l.kind !== "fine" && l.kind !== "bus" && l.kind !== "previous").reduce((s, l) => s + paise(l.due), 0);
  const ownAfter = rows.reduce((s, r) => s + Math.max(0, paise(Number(r.amount) || 0) - paise(r.paid)), 0);
  const owing = Math.max(0, paise(account.totals.due) - ownBefore + ownAfter);
  const fromAdvance = Math.min(paise(account.totals.advance), owing);

  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    rows.forEach((r, i) => {
      if (r.paid > 0) return;
      if (!r.name.trim()) local[`lines.${i}.name`] = "Enter the name of the fee";
      if (!r.dueDate) local[`lines.${i}.dueDate`] = "Choose the due date";
      const wrong = amountProblem(r.amount);
      if (wrong) local[`lines.${i}.amount`] = wrong;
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
    <Shell
      title={`Fees of ${account.student.name}`} studentId={account.student.id}
      icon={ListPlus}
      busy={isLoading}
      size="lg"
      wide
      onClose={onClose}
      save={() => void send()}
      saveLabel="Save fees"
      extra={
        onUseClassFees && (
          <Button variant="outline" className="sm:mr-auto" onClick={onUseClassFees} disabled={isLoading}>
            <RotateCcw className="size-4" aria-hidden />
            Use class fees
          </Button>
        )
      }
      problem={form.problem ?? form.errors.lines ?? null}
    >
      <div className="rounded-xl border border-border">
        <div aria-hidden className={cn("hidden gap-3 rounded-t-xl border-b border-border bg-surface-muted px-3 py-2.5 text-xs font-bold uppercase tracking-wide text-foreground-muted sm:grid", OWN_COLUMNS)}>
          <span>Fee name</span>
          <span>Due date</span>
          <span>Amount</span>
        </div>
        <ul aria-label="Fees" className="divide-y divide-border">
          {rows.map((r, i) => {
            const error = form.errors[`lines.${i}.name`] ?? form.errors[`lines.${i}.dueDate`] ?? form.errors[`lines.${i}.amount`] ?? form.errors[`lines.${i}.id`];
            if (r.paid > 0) {
              const full = r.paid >= Number(r.amount);
              return (
                <li key={r.key} aria-label={`${r.name}, paid, cannot be changed`} className="bg-surface-muted/60 px-3 py-2.5">
                  <div className={cn("grid items-center gap-2 text-sm sm:gap-3", OWN_COLUMNS)}>
                    <span className="flex flex-wrap items-center gap-2 px-1 font-semibold">
                      {r.name}
                      <Badge tone={full ? "success" : "info"}>{full ? "Paid" : `Part paid: ${rupees(r.paid)}`}</Badge>
                    </span>
                    <span className="px-1 text-foreground-secondary">{formatDay(r.dueDate)}</span>
                    <span className="px-1 font-semibold tabular-nums">{rupees(Number(r.amount))}</span>
                    <span title="Money is paid on this fee, so it cannot be changed" className="flex size-10 items-center justify-center justify-self-end text-foreground-muted">
                      <Lock className="size-4" aria-hidden />
                    </span>
                  </div>
                </li>
              );
            }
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
                  <Button type="button" variant="ghost" size="sm" className="size-10 justify-self-end px-0 text-danger hover:bg-danger-soft hover:text-danger" aria-label={`Remove fee ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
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
      {fromAdvance > 0 && (
        <dl aria-label="From advance" className="space-y-1 rounded-xl bg-success-soft px-4 py-3 text-sm">
          <div className="flex items-center justify-between">
            <dt className="font-semibold">Paid from advance</dt>
            <dd className="font-bold tabular-nums text-success">{rupees(fromAdvance / 100)}</dd>
          </div>
          <div className="flex items-center justify-between">
            <dt className="text-foreground-secondary">Advance left</dt>
            <dd className="font-semibold tabular-nums">{rupees((paise(account.totals.advance) - fromAdvance) / 100)}</dd>
          </div>
          {owing > fromAdvance && (
            <div className="flex items-center justify-between">
              <dt className="text-foreground-secondary">Still to pay</dt>
              <dd className="font-semibold tabular-nums">{rupees((owing - fromAdvance) / 100)}</dd>
            </div>
          )}
        </dl>
      )}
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
    <Shell title={`Optional fees: ${account.student.name}`} studentId={account.student.id} icon={ListChecks} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Save" problem={form.problem ?? form.errors.itemIds ?? null}>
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

/** Why a receipt is cancelled, one click each; the app offers the same. */
const RECEIPT_REASONS = ["Wrong amount", "Wrong student", "Made twice", "Money not received"];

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
      {payment && (
        <div className="flex flex-wrap gap-2">
          {RECEIPT_REASONS.map((words) => (
            <button
              key={words}
              type="button"
              aria-pressed={reason === words}
              onClick={() => setReason(words)}
              className={cn("rounded-xl border border-border px-3 py-1.5 text-sm font-semibold", reason === words && "border-primary! bg-primary-soft text-primary-deep")}
            >
              {words}
            </button>
          ))}
        </div>
      )}
    </Shell>
  );
}

/** A late fine let go (2026-12-07, owner): what was paid of it stays; it does not grow again. */
export function WaiveDialog({ view, onClose, fine }: Omit<Props, "account"> & { fine: FeeAccount["lines"][number] }) {
  const [reason, setReason] = useState("");
  const form = useFormErrors();
  const [waive, { isLoading }] = useWaiveFineMutation();
  const { push } = useToast();
  async function send() {
    form.reset();
    if (reason.trim().length < 3) return form.setErrors({ reason: "Say why the fine is let go" });
    try {
      await waive({ view, lineId: fine.id, reason: reason.trim() }).unwrap();
      push("success", "Fine let go");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Let go ${fine.name.toLowerCase()}?`} icon={Ban} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Let it go" problem={form.problem}>
      <p className="text-sm">{fine.paid > 0 ? `${rupees(fine.paid)} paid of it stays; the rest is not asked.` : `${rupees(fine.due)} is not asked.`}</p>
      <Field id="waive-reason" label="Reason" error={form.errors.reason}>
        <Input id="waive-reason" value={reason} maxLength={200} autoComplete="off" aria-invalid={!!form.errors.reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Shell>
  );
}

/** The bank paid a cheque or a demand draft: its money goes on the oldest fees now (2026-12-07, owner). */
export function ClearDialog({ view, onClose, payment }: Omit<Props, "account"> & { payment: FeePayment }) {
  const form = useFormErrors();
  const [clear, { isLoading }] = useClearPaymentMutation();
  const { push } = useToast();
  async function send() {
    form.reset();
    try {
      await clear({ view, paymentId: payment.id }).unwrap();
      push("success", payment.mode === "dd" ? "Demand draft cleared" : "Cheque cleared");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`${modeLabel(payment.mode)} ${payment.reference ?? ""} cleared?`.replace("  ", " ")} icon={CircleCheck} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Yes, cleared" problem={form.problem}>
      <p className="text-sm">{`${rupees(payment.amount)} goes on the fees now, oldest first. Anything over what is owed is kept as advance.`}</p>
    </Shell>
  );
}

/** A cheque or a demand draft that came back: the receipt is cancelled; the school may ask the bank's charge as a fee due today. */
export function BounceDialog({ view, onClose, payment }: Omit<Props, "account"> & { payment: FeePayment }) {
  const [reason, setReason] = useState("");
  const [charge, setCharge] = useState("");
  const form = useFormErrors();
  const [bounce, { isLoading }] = useBouncePaymentMutation();
  const { push } = useToast();
  async function send() {
    form.reset();
    const local: Record<string, string> = {};
    if (reason.trim().length < 3) local.reason = "Say why it came back";
    const wrong = charge.trim() ? amountProblem(charge) : null;
    if (wrong) local.charge = wrong;
    form.setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      await bounce({ view, paymentId: payment.id, reason: reason.trim(), charge: charge.trim() ? Number(charge) : null }).unwrap();
      push("success", "Marked as bounced");
      onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`${modeLabel(payment.mode)} ${payment.reference ?? ""} bounced?`.replace("  ", " ")} icon={Ban} tone="danger" busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Mark bounced" problem={form.problem}>
      <p className="text-sm">{`Receipt ${payment.number} of ${rupees(payment.amount)} is cancelled. The fees stay due.`}</p>
      <Field id="bounce-reason" label="Reason" error={form.errors.reason}>
        <Input id="bounce-reason" value={reason} maxLength={200} autoComplete="off" aria-invalid={!!form.errors.reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Field id="bounce-charge" label="Bounce charge" optional error={form.errors.charge}>
        <Input id="bounce-charge" type="number" inputMode="decimal" min={0} prefix="₹" value={charge} aria-invalid={!!form.errors.charge} onChange={(e) => setCharge(e.target.value)} />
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
    <Shell title={`Final fees: ${account.student.name}`} studentId={account.student.id} icon={LogOut} busy={isLoading} onClose={onClose} save={() => void send()} saveLabel="Save final fees" problem={form.problem}>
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
export function RefundDialog({ account, view, onClose, onSaved }: Props & { /** The new return's id, to show its voucher. */ onSaved?: (id: string) => void }) {
  // Money received and not yet given back (the advance included).
  const free = (Math.round(account.totals.received * 100) - Math.round(account.totals.refunded * 100)) / 100;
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
      const before = new Set(account.refunds.map((r) => r.id));
      const answer = await give({ view, body: { amount: Number(amount), paidOn: date, mode, reference: mode === "cash" ? null : reference.trim() || null, note: note.trim(), yearId: account.year.id } }).unwrap();
      push("success", "Saved");
      const given = answer.data.refunds?.find((r) => !before.has(r.id));
      if (given && onSaved) onSaved(given.id);
      else onClose();
    } catch (err) {
      form.fail(err);
    }
  }
  return (
    <Shell title={`Give money back: ${account.student.name}`} studentId={account.student.id} icon={Undo2} busy={isLoading} size="lg" onClose={onClose} save={() => void send()} saveLabel="Save" problem={form.problem}>
      <MoneyFields account={account} amount={amount} setAmount={setAmount} date={date} setDate={setDate} mode={mode} setMode={setMode} reference={reference} setReference={setReference} errors={form.errors} />
      <Field id="refund-note" label="What is given back" error={form.errors.note}>
        <Input id="refund-note" value={note} maxLength={200} autoComplete="off" placeholder="Caution money" aria-invalid={!!form.errors.note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Shell>
  );
}
