import { useState } from "react";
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
import type { Teacher } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { cn } from "../../utils/helpers";
import { DOCUMENT_ACCEPT, documentForm } from "../../utils/documents";
import { MAX_PHOTO_BYTES, photoForm, shrinkPhoto } from "../../utils/image";
import { RESUME_ACCEPT, resumeForm, resumeProblem } from "../../utils/resume";
import { AskDialog } from "../students/form/AskDialog";
import { Choose, Item, iconButton, receivedOn } from "../students/profile/ProfileParts";
import { ProfileRing } from "../students/profile/ProfileRing";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/** The details of a teacher's record, and whether each is filled. */
function detailsOf(t: Teacher) {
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

/**
 * The card at the right of a teacher's page (docs/profiles.md, 2026-12-05), as a student's: how complete the record is, the joining documents
 * with a green tick for those received and **Upload** for the others (none is compulsory), and the details still missing.
 * `mayChange`: upload and remove; `mayOpenFiles`: download (the papers have Aadhaar, PAN and bank numbers); `locked`: a teacher who left,
 * whose buttons stay but are off.
 */
export function TeacherProfileCard({ teacher, editHref, mayChange, mayGive = false, mayOpenFiles, locked }: { teacher: Teacher; editHref: string; mayChange: boolean; /** Whoever may only add a teacher (the reception) gives the papers that have not come; changing or removing one takes `mayChange`. */ mayGive?: boolean; mayOpenFiles: boolean; locked: boolean }) {
  const { id } = teacher;
  const { push } = useToast();
  const base = `/staff/teachers/${id}/documents` as const;
  const res = useGetDocumentsQuery(base);
  // The photo and the resume are the same reads as the rest of the page.
  const photoRes = useGetPersonPhotoQuery({ kind: "teacher", id });
  const resumeRes = useGetResumeQuery(id);
  const [upload] = useUploadDocumentMutation();
  const [remove] = useRemoveDocumentMutation();
  const [savePhoto] = useSavePersonPhotoMutation();
  const [saveResume] = useSaveResumeMutation();
  const [removeResume] = useRemoveResumeMutation();
  const [download] = useDownloadSheetMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ key: string; label: string } | null>(null);
  const documents = res.data?.data.documents;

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
  const details = detailsOf(teacher);
  const documentsDone = documents.filter((d) => d.file).length + (hasPhoto ? 1 : 0) + (resume ? 1 : 0);
  const documentsAll = documents.length + 2;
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

  async function sendDocument(key: string, label: string, chosen: File) {
    const body = await documentForm(chosen);
    if (!body) return setProblem(`${label}: the file is bigger than 2 MB. Choose a smaller file.`);
    await run(
      key,
      async () => {
        await upload({ base, key, body }).unwrap();
        push("success", `${label} uploaded`);
      },
      `${label} could not be uploaded. Please try again.`
    );
  }

  async function sendResume(chosen: File) {
    const wrong = resumeProblem(chosen);
    if (wrong) return setProblem(wrong);
    await run("resume", () => saveResume({ owner: id, body: resumeForm(chosen) }).unwrap(), "The resume could not be saved. Please try again.");
  }

  async function sendPhoto(chosen: File) {
    const small = await shrinkPhoto(chosen);
    if (small.size > MAX_PHOTO_BYTES) return setProblem("The photo is too big. Choose a smaller picture.");
    await run("photo", () => savePhoto({ kind: "teacher", id, body: photoForm(small, chosen.name) }).unwrap(), "The photo could not be saved. Please try again.");
  }

  const busy = working !== null || locked;
  const fileButtons = (key: string, label: string, url: `/staff/teachers/${string}/resume/file` | `/staff/teachers/${string}/documents/${string}`, fileName: string, accept: string, onFile: (file: File) => void, name?: string) => ({
    download: mayOpenFiles && (
      <button type="button" className={iconButton} aria-label={`Download ${label}`} title="Download" onClick={() => void run(key, () => download({ url, fallbackName: fileName }).unwrap(), "The file could not be downloaded.")}>
        <Download className="size-4" aria-hidden />
      </button>
    ),
    choose: mayChange && <Choose label={label} name={name} accept={accept} again busy={working === key} disabled={busy} onFile={onFile} />,
    remove: mayChange && (
      <button type="button" className={cn(iconButton, "hover:text-danger")} disabled={busy} aria-label={`Remove ${label}`} title="Remove" onClick={() => setRemoving({ key, label })}>
        <Trash2 className="size-4" aria-hidden />
      </button>
    ),
  });
  const received = (parts: ReturnType<typeof fileButtons>) => (
    <>
      {parts.download}
      {parts.choose}
      {parts.remove}
    </>
  );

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
        <Item label="Teacher photo" done={hasPhoto}>
          {(mayChange || (mayGive && !hasPhoto)) && <Choose label="Teacher photo" accept="image/png,image/jpeg,image/webp" again={hasPhoto} busy={working === "photo"} disabled={busy} onFile={(f) => void sendPhoto(f)} />}
        </Item>
        <Item label="Resume" done={!!resume} note={resume ? resume.name : undefined}>
          {resume
            ? received(fileButtons("resume", "Resume", `/staff/teachers/${id}/resume/file`, resume.name, RESUME_ACCEPT, (f) => void sendResume(f)))
            : (mayChange || mayGive) && <Choose label="Resume" name="Upload resume" accept={RESUME_ACCEPT} again={false} busy={working === "resume"} disabled={busy} onFile={(f) => void sendResume(f)} />}
        </Item>
        {documents.map((d) => (
          <Item key={d.key} label={d.label} done={!!d.file} note={d.file ? `Received ${receivedOn(d.file.uploadedAt)}` : undefined}>
            {d.file
              ? received(fileButtons(d.key, d.label, `/staff/teachers/${id}/documents/${d.key}`, d.file.name, DOCUMENT_ACCEPT, (f) => void sendDocument(d.key, d.label, f)))
              : (mayChange || mayGive) && <Choose label={d.label} accept={DOCUMENT_ACCEPT} again={false} busy={working === d.key} disabled={busy} onFile={(f) => void sendDocument(d.key, d.label, f)} />}
          </Item>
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
            void run(removing.key, () => (removing.key === "resume" ? removeResume(id).unwrap() : remove({ base, key: removing.key }).unwrap()), "The file could not be removed.")
          }
        >
          <p>The file uploaded for {teacher.name} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
    </Card>
  );
}
