import { useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { documentPart, isFresh, mayChangeNow, runKey } from "../../utils/changeRequests";
import { ChangeTill } from "../requests/ChangeTill";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { Download, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router";
import {
  useGetPersonPhotoQuery,
  useGetResumeQuery,
  useGetDocumentsQuery,
  useRemoveResumeMutation,
  useRemoveDocumentMutation,
  useSavePersonPhotoMutation,
  useSaveResumeMutation,
  useUploadDocumentMutation,
} from "../../redux/api/profileApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { StaffMember, Teacher } from "../../types";
import { DEFAULT_STAFF_RULES, type StaffDetailKey, type StaffFieldRules } from "../../constants/staffFields";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { DOCUMENT_ACCEPT, documentForm, documentTooBig } from "../../utils/documents";
import { MAX_PHOTO_BYTES, photoForm, shrinkPhoto } from "../../utils/image";
import { RESUME_ACCEPT, resumeForm, resumeProblem } from "../../utils/resume";
import { AskDialog } from "../students/form/AskDialog";
import { Choose, DocumentRows, Item, iconButton, type Side } from "../students/profile/ProfileParts";
import { ProfileRing } from "../students/profile/ProfileRing";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/** The details of a teacher's record, and whether each is filled. */
function teacherDetails(t: Teacher) {
  const a = t.address;
  return [
    { label: "Mobile number", done: !!t.mobile },
    { label: "Email", done: !!t.email },
    { label: "Gender", done: !!t.gender },
    { label: "Date of birth", done: !!t.dateOfBirth },
    { label: "Address", done: !!(a.line1 && a.city && a.state && a.pincode) },
    { label: "Employee code", done: !!t.employeeCode },
    { label: "Designation", done: !!t.designation },
    { label: "Qualification", done: !!t.qualification },
    { label: "Joining date", done: !!t.joiningDate },
  ];
}

/** The same for a staff member's record: only what the school asks (Staff > Manage fields). */
function staffDetails(m: StaffMember, rules: StaffFieldRules) {
  const a = m.address;
  const parts = ([["address", a.line1], ["city", a.city], ["state", a.state], ["pincode", a.pincode]] as const).filter(([key]) => rules[key] !== "hidden");
  const one = (key: StaffDetailKey, label: string, value: unknown) => (rules[key] !== "hidden" ? [{ label, done: !!value }] : []);
  return [
    { label: "Mobile number", done: !!m.mobile },
    ...one("email", "Email", m.email),
    ...one("gender", "Gender", m.gender),
    ...one("dateOfBirth", "Date of birth", m.dateOfBirth),
    ...(parts.length > 0 ? [{ label: "Address", done: parts.every(([, value]) => !!value) }] : []),
    ...one("employeeCode", "Employee code", m.employeeCode),
    ...one("designation", "Designation", m.designation),
    ...one("joiningDate", "Joining date", m.joiningDate),
  ];
}

interface CardRights {
  editHref: string;
  mayChange: boolean;
  /** Whoever may only add the person (the reception) gives the papers that have not come; changing or removing one takes `mayChange`. */
  mayGive?: boolean;
  mayOpenFiles: boolean;
  locked: boolean;
}

export function TeacherProfileCard({ teacher, ...rights }: CardRights & { teacher: Teacher }) {
  return <PersonProfileCard kind="teacher" id={teacher.id} name={teacher.name} details={teacherDetails(teacher)} {...rights} />;
}

/** A staff member's: the same card, without a resume. */
export function StaffProfileCard({ member, rules = DEFAULT_STAFF_RULES, ...rights }: CardRights & { member: StaffMember; rules?: StaffFieldRules }) {
  return <PersonProfileCard kind="staff" id={member.id} name={member.name} details={staffDetails(member, rules)} {...rights} />;
}

/**
 * The card at the right of a teacher's or a staff member's page (docs/profiles.md, 2026-12-05), as a student's: how complete the record is,
 * the joining documents with a green tick for those received and **Upload** for the others (none is compulsory), and the details still missing.
 * `mayChange`: upload and remove; `mayOpenFiles`: download (the papers have Aadhaar, PAN and bank numbers); `locked`: a person who left,
 * whose buttons stay but are off. Only a teacher has a resume.
 */
function PersonProfileCard({ kind, id, name, details, editHref, mayChange, mayGive = false, mayOpenFiles, locked }: CardRights & { kind: "teacher" | "staff"; id: string; name: string; details: { label: string; done: boolean }[] }) {
  const { push } = useToast();
  const teaches = kind === "teacher";
  const base = teaches ? (`/staff/teachers/${id}/documents` as const) : (`/staff/members/${id}/documents` as const);
  const res = useGetDocumentsQuery(base);
  // The photo and the resume are the same reads as the rest of the page.
  const photoRes = useGetPersonPhotoQuery({ kind, id });
  const resumeRes = useGetResumeQuery(id, { skip: !teaches });
  const [upload] = useUploadDocumentMutation();
  const [remove] = useRemoveDocumentMutation();
  const [savePhoto] = useSavePersonPhotoMutation();
  const [saveResume] = useSaveResumeMutation();
  const [removeResume] = useRemoveResumeMutation();
  const [download] = useDownloadSheetMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ key: string; label: string; side: Side } | null>(null);
  const lock = useChangeLock(!!res.data?.data.documents.some((d) => d.file || d.back));
  const confirm = useConfirmUpload();
  const documents = res.data?.data.documents;
  // A document given is locked (docs/requests.md; a resume is not): changing or removing it takes the school admin, or a request the admin accepted.
  const requestTarget = res.data?.data.requestTarget ?? null;

  if (!documents) {
    if (res.error) {
      return (
        <Card className="space-y-3 p-5 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the documents."}</p>
          <Button variant="outline" size="sm" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      );
    }
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  const hasPhoto = !!photoRes.data?.data.photo;
  const resume = resumeRes.data?.data.resume ?? null;
  const documentsDone = documents.filter((d) => d.file).length + (hasPhoto ? 1 : 0) + (resume ? 1 : 0);
  const documentsAll = documents.length + (teaches ? 2 : 1);
  const detailsDone = details.filter((d) => d.done).length;
  const percent = Math.floor(((documentsDone + detailsDone) * 100) / (documentsAll + details.length));

  /** One thing at a time: its row shows it is working, and what went wrong is said under the list. */
  async function run(key: string, work: () => Promise<unknown>, failed: string) {
    setWorking(key);
    setProblem(null);
    try {
      await work();
    } catch (err) {
      setProblem(getApiError(err)?.message ?? failed);
    } finally {
      setWorking(null);
    }
  }

  async function sendDocument(key: string, label: string, chosen: File, side: Side) {
    const body = await documentForm(chosen);
    if (!body) return setProblem(documentTooBig(label, chosen));
    await run(
      runKey(key, side),
      async () => {
        await upload({ base, key, body, side }).unwrap();
        lock.refresh();
        push("success", `${label} uploaded`);
      },
      `${label} could not be uploaded. Please try again.`
    );
  }

  async function sendResume(chosen: File) {
    const wrong = resumeProblem(chosen);
    if (wrong) return setProblem(wrong);
    await run(
      "resume",
      () => saveResume({ owner: id, body: resumeForm(chosen) }).unwrap(),
      "The resume could not be saved. Please try again."
    );
  }

  async function sendPhoto(chosen: File) {
    const small = await shrinkPhoto(chosen);
    if (small.size > MAX_PHOTO_BYTES) return setProblem("The photo is too big. Choose a smaller picture.");
    await run("photo", () => savePhoto({ kind, id, body: photoForm(small, chosen.name) }).unwrap(), "The photo could not be saved. Please try again.");
  }

  const busy = working !== null || locked;
  const photoLabel = teaches ? "Teacher photo" : "Photo";
  /** The buttons of a file given: download, upload again (asked first), remove; or Request while it is locked. `target` null: never locked (the resume). */
  const fileButtons = (
    key: string,
    side: Side,
    label: string,
    target: { kind: "person_document"; targetId: string; part: string } | null,
    url: `/staff/teachers/${string}/resume/file` | `/staff/${"teachers" | "members"}/${string}/documents/${string}`,
    file: { name: string; changeableUntil?: string },
    accept: string,
    onFile: (file: File) => void
  ) => {
    // Their own file, given less than 15 minutes ago: still theirs to change; then the lock.
    const state = target?.targetId ? lock.stateOf(target, !isFresh(file)) : "free";
    const open = mayChangeNow(state);
    return (
      <>
        {mayOpenFiles && (
          <button type="button" className={iconButton} aria-label={`Download ${label}`} title="Download" onClick={() => void run(runKey(key, side), () => download({ url, params: side === "back" ? { side } : undefined, fallbackName: file.name }).unwrap(), "The file could not be downloaded.")}>
            <Download className="size-4" aria-hidden />
          </button>
        )}
        {target && (mayChange || mayGive) && <LockedActions state={state} target={target} label={label} />}
        {target && (mayChange || mayGive) && <ChangeTill of={[file]} />}
        {(mayChange || mayGive) && open && <Choose label={label} accept={accept} again busy={working === runKey(key, side)} disabled={busy} onFile={(f) => (target ? confirm.ask(label, () => onFile(f)) : onFile(f))} />}
        {mayChange && open && (
          <button type="button" className={cn(iconButton, "hover:text-danger")} disabled={busy} aria-label={`Remove ${label}`} title="Remove" onClick={() => setRemoving({ key, label, side })}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </>
    );
  };

  return (
    <Card className="p-5" role="region" aria-label="Profile">
      <h2 className="text-section-heading">Profile</h2>
      <p className="text-xs text-foreground-muted">Documents are optional: add them any time.</p>

      <ProfileRing percent={percent} />

      <dl className="space-y-1.5 text-sm">
        {[
          ["Documents", documentsDone, documentsAll],
          ["Details", detailsDone, details.length],
        ].map(([name, done, all]) => (
          <div key={name} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-foreground-muted">
              <span aria-hidden className={cn("size-2.5 rounded-full", done === all ? "bg-success" : "bg-warning")} />
              {name}
            </dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {done} of {all}
            </dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-5 border-t border-border pt-4 text-sm font-bold text-foreground">Documents</h3>
      <ul aria-label="Documents" className="divide-y divide-border/70">
        <Item label={photoLabel} done={hasPhoto}>
          {(mayChange || (mayGive && !hasPhoto)) && <Choose feature="photoUpload" label={photoLabel} accept="image/png,image/jpeg,image/webp" again={hasPhoto} busy={working === "photo"} disabled={busy} onFile={(f) => void sendPhoto(f)} />}
        </Item>
        {teaches && (
        <Item label="Resume" done={!!resume} note={resume ? resume.name : undefined}>
          {resume
            ? fileButtons("resume", "front", "Resume", null, `/staff/teachers/${id}/resume/file`, resume, RESUME_ACCEPT, (f) => void sendResume(f))
            : (mayChange || mayGive) && <Choose label="Resume" name="Upload resume" accept={RESUME_ACCEPT} again={false} busy={working === "resume"} disabled={busy} onFile={(f) => void sendResume(f)} />}
        </Item>
        )}
        {documents.map((d) => (
          <DocumentRows key={d.key} label={d.label} front={d.file} back={d.back ?? null}>
            {(side, file, label) =>
              file
                ? fileButtons(d.key, side, label, { kind: "person_document", targetId: requestTarget ?? "", part: documentPart(d.key, side) }, `${base}/${d.key}`, file, DOCUMENT_ACCEPT, (f) => void sendDocument(d.key, label, f, side))
                : (mayChange || mayGive) && <Choose label={label} accept={DOCUMENT_ACCEPT} again={false} busy={working === runKey(d.key, side)} disabled={busy} onFile={(f) => confirm.ask(label, () => void sendDocument(d.key, label, f, side))} />
            }
          </DocumentRows>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">
          {problem}
        </p>
      )}

      <h3 className="mt-4 border-t border-border pt-4 text-sm font-bold text-foreground">Details</h3>
      <ul aria-label="Details" className="divide-y divide-border/70">
        {details.map((d) => (
          <Item key={d.label} label={d.label} done={d.done}>
            {!d.done && mayChange && !locked && (
              <Link to={editHref} aria-label={`Add ${d.label}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary-deep hover:bg-surface-muted">
                <Pencil className="size-3.5" aria-hidden />
                Add
              </Link>
            )}
          </Item>
        ))}
      </ul>

      {removing && (
        <AskDialog
          title={`Remove ${removing.label}?`}
          icon={Trash2}
          confirmLabel="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={() =>
            void run(
              runKey(removing.key, removing.side),
              async () => {
                await (removing.key === "resume" ? removeResume(id).unwrap() : remove({ base, key: removing.key, side: removing.side }).unwrap());
                lock.refresh();
              },
              "The file could not be removed."
            )
          }
        >
          <p>The file uploaded for {name} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
      {confirm.dialog}
    </Card>
  );
}
