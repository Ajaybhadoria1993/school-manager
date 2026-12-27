import { isPersonName, nameLettersMessage } from "../../utils/personName";
import { nationalNumber } from "../../utils/teachers";
import { useMemo, useState } from "react";
import { MessageSquarePlus } from "lucide-react";
import { INQUIRY_GENDER_OPTIONS, INQUIRY_MOBILE_MESSAGE, INQUIRY_SOURCE_OPTIONS } from "../../constants/inquiries";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCreateInquiryMutation, useUpdateInquiryMutation } from "../../redux/api/inquiriesApi";
import type { Inquiry, InquiryBody } from "../../types";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import { isIndianMobile } from "../../utils/validators";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { ConfirmThanks, SaveAndSend, type Thanked } from "./ThankOnWhatsApp";

const empty = (): InquiryBody => ({
  parentName: "",
  mobile: "",
  email: "",
  childName: "",
  childDob: "",
  childGender: "",
  classId: "",
  className: "",
  session: "",
  previousSchool: "",
  source: "walk_in",
  notes: "",
  nextFollowUp: "",
});

const bodyOf = (i: Inquiry): InquiryBody => ({
  parentName: i.parentName,
  mobile: i.mobile,
  email: i.email ?? "",
  childName: i.childName,
  childDob: i.childDob ?? "",
  childGender: i.childGender ?? "",
  classId: i.classId ?? "",
  className: i.className ?? "",
  session: i.session ?? "",
  previousSchool: i.previousSchool ?? "",
  source: i.source,
  notes: i.notes ?? "",
  nextFollowUp: i.nextFollowUp ?? "",
});

/** Only what was changed: the follow-up day of an inquiry that is late must not be sent again just because the phone number was fixed. */
function changesOf(before: InquiryBody, after: InquiryBody): Partial<InquiryBody> {
  const out: Partial<InquiryBody> = {};
  for (const key of Object.keys(after) as (keyof InquiryBody)[]) if (after[key] !== before[key]) (out as Record<string, string>)[key] = after[key];
  return out;
}

/** Write down an inquiry (a parent came, called or wrote), or change one: the family, the child, the class they ask for and when to ring them next. */
export function InquiryDialog({ inquiry, onClose, onSaved }: { inquiry?: Inquiry; onClose: () => void; onSaved?: (saved: Inquiry) => void }) {
  const first = useMemo(() => (inquiry ? bodyOf(inquiry) : empty()), [inquiry]);
  const [form, setForm] = useState<InquiryBody>(first);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [create, creating] = useCreateInquiryMutation();
  const [update, updating] = useUpdateInquiryMutation();
  const structure = useGetStructureQuery();
  const { push } = useToast();
  /** Which button is saving, and the saved inquiry whose thank-you is asked about. */
  const [sending, setSending] = useState(false);
  const [thanks, setThanks] = useState<Thanked | null>(null);
  const busy = creating.isLoading || updating.isLoading;
  const set = <K extends keyof InquiryBody>(key: K, value: InquiryBody[K]) => setForm((f) => ({ ...f, [key]: value }));
  const today = todayInIndia();

  const classes = [...(structure.data?.data.classes ?? [])].sort((a, b) => a.order - b.order);
  const classOptions = classes.map((c) => ({ value: c.id, label: c.name }));

  async function save(send = false) {
    setProblem(null);
    setSending(send);
    const local: Record<string, string> = {};
    if (!form.parentName.trim()) local.parentName = "Write the parent's name";
    else if (!isPersonName(form.parentName)) local.parentName = nameLettersMessage("parent's name");
    if (!isIndianMobile(nationalNumber(form.mobile))) local.mobile = INQUIRY_MOBILE_MESSAGE;
    if (!form.childName.trim()) local.childName = "Write the child's name";
    else if (!isPersonName(form.childName)) local.childName = nameLettersMessage("child's name");
    if (form.nextFollowUp && form.nextFollowUp < today && form.nextFollowUp !== first.nextFollowUp) local.nextFollowUp = "The follow-up day cannot be before today";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const body = { ...form, mobile: nationalNumber(form.mobile) };
      const saved = inquiry
        ? (await update({ id: inquiry.id, body: changesOf(first, body) }).unwrap()).data
        : (await create(body).unwrap()).data;
      push("success", inquiry ? "Saved" : `Inquiry ${saved.number} saved`);
      onSaved?.(saved);
      if (send) setThanks({ id: saved.id, name: saved.parentName, mobile: saved.mobile });
      else onClose();
    } catch (err) {
      const e = getApiError(err);
      const details = Array.isArray(e?.details) ? (e?.details as { path?: string; message?: string }[]) : [];
      setErrors(Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])));
      setProblem(e?.message ?? "Could not save. Please try again.");
    }
  }

  if (thanks) return <ConfirmThanks to={thanks} onClose={onClose} />;

  return (
    <AppModal
      title={inquiry ? `Change ${inquiry.number}` : "New inquiry"}
      icon={MessageSquarePlus}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <CancelButton onClose={onClose} disabled={busy} />
          {!inquiry && <SaveAndSend onClick={() => void save(true)} loading={busy && sending} disabled={busy} />}
          <Button onClick={() => void save()} loading={busy && !sending} disabled={busy}>
            {inquiry ? "Save" : "Save inquiry"}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="inq-parentName" label="Parent's name" error={errors.parentName}>
          <Input id="inq-parentName" value={form.parentName} onChange={(e) => set("parentName", e.target.value)} maxLength={80} autoFocus />
        </Field>
        <Field id="inq-mobile" label="Mobile number" error={errors.mobile}>
          <Input id="inq-mobile" type="tel" inputMode="numeric" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} placeholder="98765 43210" maxLength={16} />
        </Field>
        <Field id="inq-childName" label="Child's name" error={errors.childName}>
          <Input id="inq-childName" value={form.childName} onChange={(e) => set("childName", e.target.value)} maxLength={80} />
        </Field>
        <Field id="inq-class" label="Class wanted" optional error={errors.classId}>
          {classOptions.length > 0 ? (
            <Select id="inq-class" value={form.classId} options={[{ value: "", label: "Not decided" }, ...classOptions]} onChange={(v) => setForm((f) => ({ ...f, classId: v, className: "" }))} />
          ) : (
            <Input id="inq-class" value={form.className} onChange={(e) => set("className", e.target.value)} maxLength={80} />
          )}
        </Field>
        <Field id="inq-childDob" label="Child's date of birth" optional error={errors.childDob}>
          <DateBox id="inq-childDob" label="date of birth" value={form.childDob} onChange={(d) => set("childDob", d)} max={addDays(today, -1)} />
        </Field>
        <Field id="inq-childGender" label="Boy or girl" optional error={errors.childGender}>
          <Select id="inq-childGender" value={form.childGender} options={[{ value: "", label: "Not said" }, ...INQUIRY_GENDER_OPTIONS]} onChange={(v) => set("childGender", v as InquiryBody["childGender"])} />
        </Field>
        <Field id="inq-session" label="For the session" optional error={errors.session}>
          <Input id="inq-session" value={form.session} onChange={(e) => set("session", e.target.value)} placeholder="2027-2028" maxLength={20} />
        </Field>
        <Field id="inq-previousSchool" label="Present school" optional error={errors.previousSchool}>
          <Input id="inq-previousSchool" value={form.previousSchool} onChange={(e) => set("previousSchool", e.target.value)} maxLength={120} />
        </Field>
        <Field id="inq-email" label="Email" optional error={errors.email}>
          <Input id="inq-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} maxLength={120} />
        </Field>
        <Field id="inq-source" label="Heard of the school from" error={errors.source}>
          <Select id="inq-source" value={form.source} options={INQUIRY_SOURCE_OPTIONS} onChange={(v) => set("source", v as InquiryBody["source"])} />
        </Field>
        <Field id="inq-nextFollowUp" label="Ring them again on" optional error={errors.nextFollowUp}>
          <DateBox
            id="inq-nextFollowUp"
            label="follow-up day"
            value={form.nextFollowUp}
            onChange={(d) => set("nextFollowUp", d)}
            min={form.nextFollowUp && form.nextFollowUp < today ? undefined : today}
            shortcuts={[
              { label: "Tomorrow", value: addDays(today, 1) },
              { label: "In a week", value: addDays(today, 7) },
            ]}
          />
        </Field>
        <Field id="inq-notes" label="Note" optional error={errors.notes} className="sm:col-span-2">
          <Textarea id="inq-notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
        </Field>
      </div>
      <ModalError message={problem} />
    </AppModal>
  );
}
