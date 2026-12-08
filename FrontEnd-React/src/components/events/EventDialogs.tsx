import { useState } from "react";
import { Ban, IndianRupee, PartyPopper, ReceiptText } from "lucide-react";
import { MODES_NEEDING_NUMBER, NEEDS_NUMBER_MESSAGE } from "../../constants/accounts";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCancelEventReceiptMutation, useCreateEventMutation, usePayForEventMutation, useUpdateEventMutation } from "../../redux/api/eventsApi";
import type { EventBody, EventPayMode, EventReceipt, EventStudent, Participation, SchoolEvent } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";
import { todayInIndia } from "../../utils/students";
import { PaperActions } from "../accounts/PaperActions";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { ChipPicker } from "../ui/ChipPicker";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { MultiSelect, Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { EVENT_MODES, EVENT_MODE_NAMES } from "./look";

/** The server's refusals, `details[]` of path and message, as one message per box. */
function problemOf(err: unknown, fallback = "Could not save. Please try again.") {
  const e = getApiError(err);
  const details = Array.isArray(e?.details) ? (e?.details as { path?: string; message?: string }[]) : [];
  return {
    errors: Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])) as Record<string, string>,
    message: details.length > 0 ? null : (e?.message ?? fallback),
  };
}

/**
 * Add or change an event: its name, days, the classes (or the whole school), details for the parents, the money asked of each child (left
 * empty: none) and whether every child takes part or only those whose parents say yes. The server keeps the amount and who takes part once
 * money was taken, and says so.
 */
export function EventDialog({ event, onClose, onSaved }: { event?: SchoolEvent; onClose: () => void; onSaved?: (saved: SchoolEvent) => void }) {
  const today = todayInIndia();
  const structure = useGetStructureQuery();
  const classes = (structure.data?.data.classes ?? []).filter((c) => c.status !== "inactive" || event?.classIds.includes(c.id));
  const [form, setForm] = useState({
    title: event?.title ?? "",
    startDate: event?.startDate ?? "",
    endDate: event && event.endDate !== event.startDate ? event.endDate : "",
    scope: event && !event.everyone ? "some" : "all",
    classIds: event?.classIds ?? [],
    note: event?.note ?? "",
    amount: event?.charge ? String(event.charge.amount) : "",
    dueDate: event?.charge?.dueDate ?? "",
    participation: (event?.participation ?? "compulsory") as Participation,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [create, creating] = useCreateEventMutation();
  const [update, updating] = useUpdateEventMutation();
  const busy = creating.isLoading || updating.isLoading;
  const { push } = useToast();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const last = form.endDate || form.startDate;

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.title.trim()) local.title = "Write the name of the event";
    if (!form.startDate) local.startDate = "Choose the day";
    if (form.endDate && form.startDate && form.endDate < form.startDate) local.endDate = "The last day cannot be before the first";
    if (form.scope === "some" && form.classIds.length === 0) local.classIds = "Choose the classes";
    const amount = Number(form.amount);
    if (form.amount && (!Number.isInteger(amount) || amount < 1)) local["charge.amount"] = "Enter the amount in rupees";
    if (form.amount && form.dueDate && last && form.dueDate > last) local["charge.dueDate"] = "The pay-by day cannot be after the event";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body: EventBody = {
      title: form.title.trim(),
      startDate: form.startDate,
      endDate: form.endDate || null,
      classIds: form.scope === "all" ? [] : form.classIds,
      note: form.note.trim() || null,
      charge: form.amount ? { amount, dueDate: form.dueDate || null } : null,
      participation: form.participation,
    };
    try {
      const saved = (event ? await update({ id: event.id, body }).unwrap() : await create(body).unwrap()).data;
      push("success", `${saved.title} saved`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message ?? Object.values(p.errors)[0] ?? null);
    }
  }

  return (
    <AppModal
      title={event ? `Change ${event.title}` : "Add event"}
      icon={PartyPopper}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save event
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="event-title" label="Name of the event" error={errors.title} className="sm:col-span-2">
          <Input id="event-title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={80} placeholder="Annual Function" autoFocus />
        </Field>
        <Field id="event-start" label="Day" error={errors.startDate}>
          <DateBox id="event-start" label="Day of the event" value={form.startDate} min={event ? undefined : today} onChange={(d) => set("startDate", d)} invalid={!!errors.startDate} />
        </Field>
        <Field id="event-end" label="Last day" optional error={errors.endDate}>
          <DateBox id="event-end" label="Last day of the event" value={form.endDate} min={form.startDate || undefined} onChange={(d) => set("endDate", d)} invalid={!!errors.endDate} />
        </Field>
        <Field id="event-scope" label="For" className="sm:col-span-2">
          <ChipPicker
            label="For"
            value={form.scope}
            onChange={(v) => set("scope", v)}
            options={[
              { value: "all", label: "Whole school" },
              { value: "some", label: "Some classes" },
            ]}
          />
        </Field>
        {form.scope === "some" && (
          <Field id="event-classes" label="Classes" error={errors.classIds} className="sm:col-span-2">
            <MultiSelect id="event-classes" placeholder="Choose the classes" value={form.classIds} onChange={(v) => set("classIds", v)} options={classes.map((c) => ({ value: c.id, label: c.name }))} />
          </Field>
        )}
        <Field id="event-amount" label="Money a child (₹)" optional error={errors["charge.amount"]}>
          <Input id="event-amount" type="number" inputMode="numeric" min={1} value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="500" />
        </Field>
        {form.amount ? (
          <Field id="event-due" label="Pay by" optional error={errors["charge.dueDate"]}>
            <DateBox id="event-due" label="Pay by" value={form.dueDate} max={last || undefined} onChange={(d) => set("dueDate", d)} invalid={!!errors["charge.dueDate"]} />
          </Field>
        ) : (
          <span className="hidden sm:block" />
        )}
        <Field id="event-who" label="Who takes part" className="sm:col-span-2">
          <ChipPicker
            label="Who takes part"
            value={form.participation}
            onChange={(v) => set("participation", v as Participation)}
            options={[
              { value: "compulsory", label: "Every child" },
              { value: "optional", label: "Those who say yes" },
            ]}
          />
        </Field>
        <Field id="event-note" label="Details for parents" optional error={errors.note} className="sm:col-span-2">
          <Textarea id="event-note" rows={2} value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={500} placeholder="5 PM in the school ground, come in white dress" />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}

/** Takes a child's money for the event (all that is due, or a part), then offers its receipt to save or send. */
export function CollectDialog({ event, student, onClose }: { event: SchoolEvent; student: EventStudent; onClose: () => void }) {
  const today = todayInIndia();
  const due = student.status === "not_asked" ? (event.charge?.amount ?? 0) - student.paid : student.due;
  const [form, setForm] = useState({ amount: String(due), mode: "cash" as EventPayMode, reference: "", paidOn: today, note: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<EventReceipt | null>(null);
  const [pay, state] = usePayForEventMutation();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const needsNumber = MODES_NEEDING_NUMBER.includes(form.mode);

  async function save() {
    setProblem(null);
    const local: Record<string, string> = {};
    const amount = Number(form.amount);
    if (!Number.isInteger(amount) || amount < 1) local.amount = "Enter the amount in rupees";
    else if (amount > due) local.amount = `Only ${rupees(due)} is still to pay`;
    if (needsNumber && !form.reference.trim()) local.reference = NEEDS_NUMBER_MESSAGE;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const saved = (
        await pay({
          id: event.id,
          studentId: student.studentId,
          body: { amount, mode: form.mode, paidOn: form.paidOn, ...(form.reference.trim() && { reference: form.reference.trim() }), ...(form.note.trim() && { note: form.note.trim() }) },
        }).unwrap()
      ).data;
      setReceipt(saved);
    } catch (err) {
      const p = problemOf(err);
      setErrors(p.errors);
      setProblem(p.message);
    }
  }

  if (receipt) return <ReceiptWindow receipt={receipt} mobile={student.guardian?.mobile ?? null} onClose={onClose} />;

  return (
    <AppModal
      title={`Take money: ${student.name}`}
      icon={IndianRupee}
      busy={state.isLoading}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={state.isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={state.isLoading}>
            Take {form.amount && Number(form.amount) > 0 ? rupees(Number(form.amount)) : "money"}
          </Button>
        </>
      }
    >
      <p className="text-sm text-foreground-muted">
        {event.title} · {student.classLabel} · Due {rupees(due)}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pay-amount" label="Amount (₹)" error={errors.amount}>
          <Input id="pay-amount" type="number" inputMode="numeric" min={1} max={due} value={form.amount} onChange={(e) => set("amount", e.target.value)} autoFocus />
        </Field>
        <Field id="pay-on" label="Date" error={errors.paidOn}>
          <DateBox id="pay-on" label="Day it was paid" value={form.paidOn} max={today} clearable={false} onChange={(d) => set("paidOn", d)} />
        </Field>
        <Field id="pay-mode" label="Paid by">
          <Select id="pay-mode" value={form.mode} onChange={(v) => set("mode", v as EventPayMode)} options={EVENT_MODES.map((m) => ({ value: m, label: EVENT_MODE_NAMES[m] }))} />
        </Field>
        <Field id="pay-reference" label={form.mode === "cheque" ? "Cheque number" : "Transaction number"} error={errors.reference} optional={!needsNumber}>
          <Input id="pay-reference" value={form.reference} onChange={(e) => set("reference", e.target.value)} maxLength={40} />
        </Field>
        <Field id="pay-note" label="Note" optional error={errors.note} className="sm:col-span-2">
          <Input id="pay-note" value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={200} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}

/** A receipt just made, or one from the list: what it is and the ways to save or send its PDF. */
export function ReceiptWindow({ receipt, mobile, onClose }: { receipt: EventReceipt; mobile?: string | null; onClose: () => void }) {
  return (
    <AppModal title={`Receipt ${receipt.number}`} icon={ReceiptText} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <p className="text-sm text-foreground">
        {receipt.studentName} · {receipt.eventTitle} · <span className="font-semibold">{rupees(receipt.amount)}</span> · {formatDay(receipt.paidOn)}
      </p>
      <div className="flex flex-wrap gap-2">
        <PaperActions
          kind="event-receipt"
          id={receipt.id}
          fileName={`Event-receipt-${receipt.number.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`}
          mobile={mobile}
          message={`Receipt for ${receipt.studentName}, ${receipt.eventTitle}, Rs. ${receipt.amount.toLocaleString("en-IN")}`}
        />
      </div>
    </AppModal>
  );
}

/** A receipt written wrongly is cancelled with the reason, never removed: the money is due again. */
export function CancelReceiptDialog({ receipt, onClose }: { receipt: EventReceipt; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cancel, state] = useCancelEventReceiptMutation();
  const { push } = useToast();

  async function send() {
    if (!reason.trim()) return setError("Write the reason");
    try {
      await cancel({ id: receipt.eventId, receiptId: receipt.id, reason: reason.trim() }).unwrap();
      push("success", `Receipt ${receipt.number} cancelled`);
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not cancel. Please try again.");
    }
  }

  return (
    <AppModal
      title={`Cancel ${receipt.number}?`}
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
            Cancel receipt
          </Button>
        </>
      }
    >
      <p className="text-sm">
        {receipt.studentName} · {rupees(receipt.amount)}. The money becomes due again.
      </p>
      <Field id="cancel-reason" label="Why" error={error ?? undefined}>
        <Textarea id="cancel-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
      </Field>
    </AppModal>
  );
}
