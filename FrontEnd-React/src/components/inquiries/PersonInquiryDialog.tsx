import { isPersonName, nameLettersMessage } from "../../utils/personName";
import { nationalNumber } from "../../utils/teachers";
import { useMemo, useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { mayChangeNow } from "../../utils/changeRequests";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { UserPlus } from "lucide-react";
import { INQUIRY_MOBILE_MESSAGE, PERSON_KIND_TEXT } from "../../constants/inquiries";
import { useCreatePersonMutation, useRemovePersonResumeMutation, useSavePersonResumeMutation, useUpdatePersonMutation } from "../../redux/api/inquiriesApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { PersonBody, PersonInquiry, PersonKind } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { resumeForm } from "../../utils/resume";
import { isIndianMobile } from "../../utils/validators";
import { ResumePicker } from "../profile/ResumePicker";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { useToast } from "../ui/toast-context";

const bodyOf = (kind: PersonKind, p?: PersonInquiry): PersonBody => ({
  kind,
  name: p?.name ?? "",
  mobile: p?.mobile ?? "",
  email: p?.email ?? "",
  wants: p?.wants ?? "",
  notes: p?.notes ?? "",
});

/**
 * A teacher or a staff member who came looking for work, or anyone who came for something else (2026-12-08): the name, the mobile number, what
 * they came for and a note, with a resume if they left one. A new person's resume is sent once they are saved; a saved person's at once. A resume
 * given is locked (docs/requests.md): asked first, and replaced or removed only with a request the school admin accepted.
 */
export function PersonInquiryDialog({ kind, person, onClose }: { kind: PersonKind; person?: PersonInquiry; onClose: () => void }) {
  const text = PERSON_KIND_TEXT[kind];
  const first = useMemo(() => bodyOf(kind, person), [kind, person]);
  const [form, setForm] = useState<PersonBody>(first);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  /** The resume chosen for someone not saved yet. */
  const [file, setFile] = useState<File | null>(null);
  const [create, creating] = useCreatePersonMutation();
  const [update, updating] = useUpdatePersonMutation();
  const [saveResume, savingResume] = useSavePersonResumeMutation();
  const [removeResume, removingResume] = useRemovePersonResumeMutation();
  const [download, downloading] = useDownloadSheetMutation();
  const [resume, setResume] = useState(person?.resume ?? null);
  const { push } = useToast();
  const lock = useChangeLock(!!person?.resume);
  const confirm = useConfirmUpload();
  const target = { kind: "inquiry_resume" as const, targetId: person?.id ?? "", part: "resume" };
  const resumeState = person ? lock.stateOf(target, !!resume) : "free";
  const busy = creating.isLoading || updating.isLoading || (!person && savingResume.isLoading);
  const set = (key: keyof PersonBody, value: string) => setForm((f) => ({ ...f, [key]: value }));

  /** A new person's resume is asked about before they are saved with it. */
  function save() {
    if (!person && file) confirm.ask("the resume", () => void saveNow());
    else void saveNow();
  }

  async function saveNow() {
    setProblem(null);
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Write the name";
    else if (!isPersonName(form.name)) local.name = nameLettersMessage("name");
    if (!isIndianMobile(nationalNumber(form.mobile))) local.mobile = INQUIRY_MOBILE_MESSAGE;
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    const body = { ...form, name: form.name.trim(), mobile: nationalNumber(form.mobile) };
    try {
      if (person) {
        const changed: Partial<PersonBody> = {};
        for (const key of ["name", "mobile", "email", "wants", "notes"] as const) if (body[key] !== first[key]) changed[key] = body[key];
        if (Object.keys(changed).length > 0) await update({ id: person.id, body: changed }).unwrap();
        push("success", "Saved");
        onClose();
        return;
      }
      const saved = (await create(body).unwrap()).data;
      if (file) {
        try {
          await saveResume({ id: saved.id, body: resumeForm(file) }).unwrap();
        } catch (err) {
          push("error", `${saved.name} is saved, but the resume was not: ${getApiError(err)?.message ?? "please upload it again"}`);
          onClose();
          return;
        }
      }
      push("success", `${saved.name} saved`);
      onClose();
    } catch (err) {
      const e = getApiError(err);
      const details = Array.isArray(e?.details) ? (e?.details as { path?: string; message?: string }[]) : [];
      setErrors(Object.fromEntries(details.filter((d) => d.path && d.message).map((d) => [d.path as string, d.message as string])));
      setProblem(e?.message ?? "Could not save. Please try again.");
    }
  }

  return (
    <AppModal
      title={person ? `Change ${person.name}` : text.title}
      icon={UserPlus}
      size="lg"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="person-name" label="Name" error={errors.name}>
          <Input id="person-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoFocus />
        </Field>
        <Field id="person-mobile" label="Mobile number" error={errors.mobile}>
          <Input id="person-mobile" type="tel" inputMode="numeric" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} placeholder="98765 43210" maxLength={16} />
        </Field>
        <Field id="person-wants" label={text.wants} optional error={errors.wants}>
          <Input id="person-wants" value={form.wants} onChange={(e) => set("wants", e.target.value)} placeholder={text.wantsExample} maxLength={80} />
        </Field>
        <Field id="person-email" label="Email" optional error={errors.email}>
          <Input id="person-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} maxLength={120} />
        </Field>
        <Field id="person-notes" label="Note" optional error={errors.notes} className="sm:col-span-2">
          <Textarea id="person-notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
        </Field>
        <ResumePicker
          optional
          className="sm:col-span-2"
          file={person ? resume : file}
          saving={!!person && savingResume.isLoading}
          removing={removingResume.isLoading}
          downloading={downloading.isLoading}
          changeOpen={mayChangeNow(resumeState)}
          lockSlot={person && <LockedActions state={resumeState} target={target} label={`Resume of ${person.name}`} />}
          confirmPick={person ? (go) => confirm.ask("the resume", go) : undefined}
          onPick={
            person
              ? async (chosen) => {
                  setResume((await saveResume({ id: person.id, body: resumeForm(chosen) }).unwrap()).data.resume);
                  lock.refresh();
                }
              : (chosen) => setFile(chosen)
          }
          onRemove={
            person
              ? async () => {
                  setResume((await removeResume(person.id).unwrap()).data.resume);
                  lock.refresh();
                }
              : () => setFile(null)
          }
          onDownload={person && resume ? () => download({ url: `/inquiries/people/${person.id}/resume/file`, fallbackName: resume.name }).unwrap() : undefined}
        />
      </div>
      <ModalError message={problem} />
      {confirm.dialog}
    </AppModal>
  );
}
