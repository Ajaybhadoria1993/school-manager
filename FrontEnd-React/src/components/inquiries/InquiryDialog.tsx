import { isPersonName, nameLettersMessage } from "../../utils/personName";
import { nationalNumber } from "../../utils/teachers";
import { useEffect, useMemo, useState } from "react";
import { MessageSquarePlus, Plus, Users, X } from "lucide-react";
import { INQUIRY_GENDER_OPTIONS, INQUIRY_MAX_CHILDREN, INQUIRY_MOBILE_MESSAGE, INQUIRY_SOURCE_OPTIONS } from "../../constants/inquiries";
import { useGetStructureQuery } from "../../redux/api/academicsApi";
import { useCreateInquiryMutation, useLookupInquiryFamilyMutation, useUpdateInquiryMutation } from "../../redux/api/inquiriesApi";
import type { Inquiry, InquiryBody, InquiryChildBody, InquiryFamilyHere } from "../../types";
import { addDays } from "../../utils/calendar";
import { getApiError } from "../../utils/apiErrors";
import { todayInIndia } from "../../utils/students";
import { isIndianMobile } from "../../utils/validators";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { DateBox } from "../ui/DateBox";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { useToast } from "../ui/toast-context";
import { ConfirmThanks, SaveAndSend, type Thanked } from "./ThankOnWhatsApp";

/** A child's boxes in the form, with a key of its own so a child taken off the middle of the list does not move the others' boxes. */
type ChildRow = InquiryChildBody & { key: string; admitted: boolean };

let nextKey = 0;
const newChild = (): ChildRow => ({ key: `new-${(nextKey += 1)}`, admitted: false, name: "", dob: "", gender: "", classId: "", className: "", previousSchool: "" });

type FamilyBody = Omit<InquiryBody, "children">;
const emptyFamily = (): FamilyBody => ({ parentName: "", mobile: "", email: "", session: "", source: "walk_in", notes: "", nextFollowUp: "" });

const familyOf = (i: Inquiry): FamilyBody => ({
  parentName: i.parentName,
  mobile: i.mobile,
  email: i.email ?? "",
  session: i.session ?? "",
  source: i.source,
  notes: i.notes ?? "",
  nextFollowUp: i.nextFollowUp ?? "",
});
const childrenOf = (i: Inquiry): ChildRow[] =>
  i.children.map((c) => ({
    key: c.id,
    id: c.id,
    admitted: !!c.admittedStudentId,
    name: c.name,
    dob: c.dob ?? "",
    gender: c.gender ?? "",
    classId: c.classId ?? "",
    className: c.className ?? "",
    previousSchool: c.previousSchool ?? "",
  }));
/** A child as the server takes them: their boxes, and their id when the inquiry has them already. */
const sent = ({ key: _key, admitted: _admitted, ...child }: ChildRow): InquiryChildBody => child;

/** Only what was changed: the follow-up day of an inquiry that is late must not be sent again just because the phone number was fixed. */
function changesOf(before: FamilyBody, after: FamilyBody): Partial<FamilyBody> {
  const out: Partial<FamilyBody> = {};
  for (const key of Object.keys(after) as (keyof FamilyBody)[]) if (after[key] !== before[key]) (out as Record<string, string>)[key] = after[key];
  return out;
}

/**
 * Write down an inquiry (a parent came, called or wrote), or change one: the family once, then each child they ask about (2026-12-29, the
 * owner: a parent with more than one child writes them all here), the class each wants, and when to ring the family next.
 */
export function InquiryDialog({ inquiry, onClose, onSaved }: { inquiry?: Inquiry; onClose: () => void; onSaved?: (saved: Inquiry) => void }) {
  const first = useMemo(() => (inquiry ? familyOf(inquiry) : emptyFamily()), [inquiry]);
  const firstChildren = useMemo(() => (inquiry ? childrenOf(inquiry) : [newChild()]), [inquiry]);
  const [form, setForm] = useState<FamilyBody>(first);
  const [children, setChildren] = useState<ChildRow[]>(firstChildren);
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
  const set = <K extends keyof FamilyBody>(key: K, value: FamilyBody[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setChild = (key: string, change: Partial<ChildRow>) => setChildren((list) => list.map((c) => (c.key === key ? { ...c, ...change } : c)));
  const today = todayInIndia();

  // A new inquiry: once the whole number is typed, the children of that number who already study here are named under it (one request a number).
  const [lookupFamily] = useLookupInquiryFamilyMutation();
  const [studying, setStudying] = useState<{ mobile: string; children: InquiryFamilyHere["children"] } | null>(null);
  const typedNumber = nationalNumber(form.mobile);
  useEffect(() => {
    if (inquiry || !isIndianMobile(typedNumber) || studying?.mobile === typedNumber) return;
    let current = true;
    lookupFamily(typedNumber)
      .unwrap()
      .then((res) => current && setStudying({ mobile: typedNumber, children: res.data.children }))
      // Only a help: nothing is said when it cannot be read.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [inquiry, typedNumber, studying?.mobile, lookupFamily]);
  const siblings = studying && studying.mobile === typedNumber ? studying.children : [];

  const classes = [...(structure.data?.data.classes ?? [])].sort((a, b) => a.order - b.order);
  const classOptions = classes.map((c) => ({ value: c.id, label: c.name }));
  const many = children.length > 1;

  function addChild() {
    setChildren((list) => [...list, newChild()]);
  }
  /** Taking a child off: their boxes go, and the messages under the boxes after them (they would point at the wrong child). */
  function removeChild(key: string) {
    setChildren((list) => list.filter((c) => c.key !== key));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([path]) => !path.startsWith("children."))));
  }

  async function save(send = false) {
    setProblem(null);
    setSending(send);
    const local: Record<string, string> = {};
    if (!form.parentName.trim()) local.parentName = "Write the parent's name";
    else if (!isPersonName(form.parentName)) local.parentName = nameLettersMessage("parent's name");
    if (!isIndianMobile(nationalNumber(form.mobile))) local.mobile = INQUIRY_MOBILE_MESSAGE;
    const seen = new Set<string>();
    children.forEach((c, i) => {
      const name = c.name.trim().toLowerCase();
      if (!name) local[`children.${i}.name`] = "Write the child's name";
      else if (!isPersonName(c.name)) local[`children.${i}.name`] = nameLettersMessage("child's name");
      else if (seen.has(name)) local[`children.${i}.name`] = "Two children have the same name";
      seen.add(name);
    });
    if (form.nextFollowUp && form.nextFollowUp < today && form.nextFollowUp !== first.nextFollowUp) local.nextFollowUp = "The follow-up day cannot be before today";
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    try {
      const family = { ...form, mobile: nationalNumber(form.mobile) };
      const list = children.map(sent);
      // The children are sent as a whole list, and only when one of them changed.
      const childrenChanged = JSON.stringify(list) !== JSON.stringify(firstChildren.map(sent));
      const saved = inquiry
        ? (await update({ id: inquiry.id, body: { ...changesOf(first, family), ...(childrenChanged ? { children: list } : {}) } }).unwrap()).data
        : (await create({ ...family, children: list }).unwrap()).data;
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
      </div>
      {siblings.length > 0 && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-xl border border-info-line bg-info-soft px-3 py-2 text-sm text-info">
          <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Already studying here: <strong>{siblings.map((c) => (c.className ? `${c.name} (${c.className})` : c.name)).join(", ")}</strong>
          </span>
        </p>
      )}

      <div className="mt-5 space-y-3">
        {children.map((c, i) => {
          const id = (box: string) => `inq-child${i}-${box}`;
          const err = (box: string) => errors[`children.${i}.${box}`];
          return (
            <section key={c.key} aria-label={many ? `Child ${i + 1}` : "Child"} className="rounded-xl border border-border bg-surface-muted/40 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {many ? `Child ${i + 1}` : "Child"}
                  {c.admitted && <Badge tone="success">Admitted</Badge>}
                </h3>
                {many && !c.admitted && (
                  <Button variant="ghost" size="sm" onClick={() => removeChild(c.key)} disabled={busy} aria-label={`Take off ${c.name.trim() || `child ${i + 1}`}`}>
                    <X className="size-4" />
                    Remove
                  </Button>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id={id("name")} label="Child's name" error={err("name")}>
                  <Input id={id("name")} value={c.name} onChange={(e) => setChild(c.key, { name: e.target.value })} maxLength={80} />
                </Field>
                <Field id={id("class")} label="Class wanted" optional error={err("classId")}>
                  {classOptions.length > 0 ? (
                    <Select id={id("class")} value={c.classId} options={[{ value: "", label: "Not decided" }, ...classOptions]} onChange={(v) => setChild(c.key, { classId: v, className: "" })} />
                  ) : (
                    <Input id={id("class")} value={c.className} onChange={(e) => setChild(c.key, { className: e.target.value })} maxLength={80} />
                  )}
                </Field>
                <Field id={id("dob")} label="Child's date of birth" optional error={err("dob")}>
                  <DateBox id={id("dob")} label="date of birth" value={c.dob} onChange={(d) => setChild(c.key, { dob: d })} max={addDays(today, -1)} />
                </Field>
                <Field id={id("gender")} label="Boy or girl" optional error={err("gender")}>
                  <Select id={id("gender")} value={c.gender} options={[{ value: "", label: "Not said" }, ...INQUIRY_GENDER_OPTIONS]} onChange={(v) => setChild(c.key, { gender: v as ChildRow["gender"] })} />
                </Field>
                <Field id={id("previousSchool")} label="Present school" optional error={err("previousSchool")} className="sm:col-span-2">
                  <Input id={id("previousSchool")} value={c.previousSchool} onChange={(e) => setChild(c.key, { previousSchool: e.target.value })} maxLength={120} />
                </Field>
              </div>
            </section>
          );
        })}
        {children.length < INQUIRY_MAX_CHILDREN && (
          <Button variant="ghost" size="sm" onClick={addChild} disabled={busy}>
            <Plus className="size-4" />
            Add another child
          </Button>
        )}
        {errors.children && <p className="text-sm text-danger">{errors.children}</p>}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field id="inq-session" label="For the session" optional error={errors.session}>
          <Input id="inq-session" value={form.session} onChange={(e) => set("session", e.target.value)} placeholder="2027-2028" maxLength={20} />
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
