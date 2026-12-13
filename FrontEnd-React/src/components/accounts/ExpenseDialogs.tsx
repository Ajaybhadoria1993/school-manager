import { nationalNumber } from "../../utils/teachers";
import { atMostTwoDecimals } from "../../utils/money";
import { useState } from "react";
import { Ban, Building2, ReceiptIndianRupee } from "lucide-react";
import { EXPENSE_MODE_NAMES, MODES_NEEDING_NUMBER, NEEDS_NUMBER_MESSAGE } from "../../constants/accounts";
import { useCancelExpenseMutation, useCreateExpenseMutation, useCreateVendorMutation, useGetExpenseOptionsQuery, useUpdateVendorMutation } from "../../redux/api/expensesApi";
import type { Expense, ExpenseBody, ExpenseMode, Vendor, VendorBody } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import { isIndianMobile } from "../../utils/validators";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";

/** The server's refusals, `details[]` of path and message, as one message per box. */
function problemOf(err: unknown) {
  const e = getApiError(err);
  const details = Array.isArray(e?.details) ? (e?.details as { path?: string; message?: string }[]) : [];
  return {
    errors: Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])) as Record<string, string>,
    message: e?.message ?? "Could not save. Please try again.",
  };
}

const NO_VENDOR = "none";

/** Writes an expense: the day, what it was for, who was paid, how much and how. The voucher (a PDF) is made from it afterwards. */
export function ExpenseDialog({ onClose, onSaved }: { onClose: () => void; onSaved?: (saved: Expense) => void }) {
  const today = todayInIndia();
  const [form, setForm] = useState({ date: today, head: "", title: "", vendorId: NO_VENDOR, amount: "", mode: "cash" as ExpenseMode, reference: "", billNumber: "", note: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const options = useGetExpenseOptionsQuery();
  const [create, state] = useCreateExpenseMutation();
  const { push } = useToast();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const needsNumber = MODES_NEEDING_NUMBER.includes(form.mode);

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.date) local.date = "Choose the date";
    if (!form.head) local.head = "Choose what it was for";
    if (!form.title.trim()) local.title = "Write the details";
    const amount = Number(form.amount);
    if (!form.amount || !(amount > 0)) local.amount = "Enter an amount above 0";
    else if (!atMostTwoDecimals(amount)) local.amount = "Use at most 2 decimals";
    if (needsNumber && !form.reference.trim()) local.reference = NEEDS_NUMBER_MESSAGE;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body: ExpenseBody = {
      date: form.date,
      head: form.head,
      title: form.title.trim(),
      amount,
      mode: form.mode,
      ...(form.vendorId !== NO_VENDOR && { vendorId: form.vendorId }),
      ...(form.reference.trim() && { reference: form.reference.trim() }),
      ...(form.billNumber.trim() && { billNumber: form.billNumber.trim() }),
      ...(form.note.trim() && { note: form.note.trim() }),
    };
    try {
      const saved = (await create(body).unwrap()).data;
      push("success", `Expense ${saved.number} saved`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  return (
    <AppModal
      title="Add expense"
      icon={ReceiptIndianRupee}
      size="lg"
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={state.isLoading}>
            Save expense
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="exp-date" label="Date" error={errors.date}>
          <DateBox id="exp-date" label="Expense date" value={form.date} onChange={(d) => set("date", d)} max={today} clearable={false} invalid={!!errors.date} />
        </Field>
        <Field id="exp-head" label="Spent on" error={errors.head}>
          <Select id="exp-head" value={form.head} onChange={(v) => set("head", v)} options={options.data?.data.heads ?? []} placeholder="Choose" invalid={!!errors.head} />
        </Field>
        <Field id="exp-title" label="Details" error={errors.title} className="sm:col-span-2">
          <Input id="exp-title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={120} placeholder="October electricity bill" autoFocus />
        </Field>
        <Field id="exp-vendor" label="Paid to" optional>
          <Select id="exp-vendor" value={form.vendorId} onChange={(v) => set("vendorId", v)} options={[{ value: NO_VENDOR, label: "No vendor" }, ...(options.data?.data.vendors ?? []).map((v) => ({ value: v.id, label: v.name }))]} />
        </Field>
        <Field id="exp-amount" label="Amount (₹)" error={errors.amount}>
          <Input id="exp-amount" type="number" inputMode="decimal" min={0} step="0.01" value={form.amount} onChange={(e) => set("amount", e.target.value)} />
        </Field>
        <Field id="exp-mode" label="Paid by">
          <Select id="exp-mode" value={form.mode} onChange={(v) => set("mode", v as ExpenseMode)} options={(options.data?.data.modes ?? (Object.keys(EXPENSE_MODE_NAMES) as ExpenseMode[])).map((m) => ({ value: m, label: EXPENSE_MODE_NAMES[m] }))} />
        </Field>
        <Field id="exp-reference" label={form.mode === "cheque" ? "Cheque number" : "Transaction number"} error={errors.reference} optional={!needsNumber}>
          <Input id="exp-reference" value={form.reference} onChange={(e) => set("reference", e.target.value)} maxLength={40} />
        </Field>
        <Field id="exp-bill" label="Bill number" optional>
          <Input id="exp-bill" value={form.billNumber} onChange={(e) => set("billNumber", e.target.value)} maxLength={40} />
        </Field>
        <Field id="exp-note" label="Note" optional error={errors.note} className="sm:col-span-2">
          <Textarea id="exp-note" rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={300} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}

/** An expense written wrongly is cancelled with the reason, never removed: it stays in the list, crossed out. */
export function CancelExpenseDialog({ expense, onClose }: { expense: Expense; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cancel, state] = useCancelExpenseMutation();
  const { push } = useToast();

  async function send() {
    if (!reason.trim()) return setError("Write the reason");
    try {
      await cancel({ id: expense.id, reason: reason.trim() }).unwrap();
      push("success", "Expense cancelled");
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not cancel. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Cancel ${expense.number}?`}
      icon={Ban}
      tone="danger"
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Keep it
          </Button>
          <Button variant="danger" onClick={() => void send()} loading={state.isLoading}>
            Cancel expense
          </Button>
        </>
      }
    >
      <p className="text-sm">The expense stays in the list, marked cancelled, and is not counted in the totals.</p>
      <Field id="cancel-reason" label="Why" error={error ?? undefined}>
        <Textarea id="cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
      </Field>
    </AppModal>
  );
}

/** A shop or a person the school pays: name, mobile, address and GST number (all but the name are optional). */
export function VendorDialog({ vendor, onClose }: { vendor?: Vendor; onClose: () => void }) {
  const [form, setForm] = useState({ name: vendor?.name ?? "", mobile: vendor?.mobile ?? "", gstin: vendor?.gstin ?? "", address: vendor?.address ?? "", note: vendor?.note ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [create, creating] = useCreateVendorMutation();
  const [update, updating] = useUpdateVendorMutation();
  const { push } = useToast();
  const busy = creating.isLoading || updating.isLoading;
  const set = <K extends keyof typeof form>(key: K, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Write the vendor's name";
    if (form.mobile.trim() && !isIndianMobile(nationalNumber(form.mobile))) local.mobile = "Enter a 10-digit mobile number";
    if (form.gstin.trim() && !/^[0-9A-Za-z]{15}$/.test(form.gstin.trim())) local.gstin = "Enter the 15-character GST number";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body: VendorBody = { name: form.name.trim(), mobile: nationalNumber(form.mobile), gstin: form.gstin.trim().toUpperCase(), address: form.address.trim(), note: form.note.trim() };
    try {
      if (vendor) await update({ id: vendor.id, body }).unwrap();
      else await create(body).unwrap();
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
      title={vendor ? `Change ${vendor.name}` : "Add vendor"}
      icon={Building2}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ven-name" label="Name" error={errors.name} className="sm:col-span-2">
          <Input id="ven-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoFocus />
        </Field>
        <Field id="ven-mobile" label="Mobile" optional error={errors.mobile}>
          <Input id="ven-mobile" inputMode="numeric" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} />
        </Field>
        <Field id="ven-gstin" label="GST number" optional error={errors.gstin}>
          <Input id="ven-gstin" value={form.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} maxLength={15} />
        </Field>
        <Field id="ven-address" label="Address" optional error={errors.address} className="sm:col-span-2">
          <Input id="ven-address" value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={200} />
        </Field>
        <Field id="ven-note" label="Note" optional error={errors.note} className="sm:col-span-2">
          <Textarea id="ven-note" rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={300} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
