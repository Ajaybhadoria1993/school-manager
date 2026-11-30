import { useRef, useState } from "react";
import { Circle, CircleCheck, Download, ListChecks, Pencil, Trash2, Upload } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useGetStudentPhotoQuery, useSaveStudentPhotoMutation } from "../../../redux/api/documentsApi";
import { useDownloadSheetMutation, useGetStudentProfileQuery, useRemoveStudentFileMutation, useUploadStudentFileMutation } from "../../../redux/api/studentsApi";
import type { StudentDetail } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { cn } from "../../../utils/helpers";
import { MAX_PHOTO_BYTES, photoForm, shrinkPhoto, shrinkPicture } from "../../../utils/image";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { AskDialog } from "../form/AskDialog";
import { ProfileRing } from "./ProfileRing";
import { DocumentListDialog } from "./DocumentListDialog";

/** The most the server takes for a document. A bigger picture is made smaller first; a bigger PDF is refused here, before it is sent. */
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

const iconButton =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-50";

/** A button that opens the file chooser: the chooser itself is out of sight. */
function Choose({ label, accept, disabled, busy, again, onFile }: { label: string; accept: string; disabled: boolean; busy: boolean; again: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={`Choose a file for ${label}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      {again ? (
        <button type="button" className={iconButton} disabled={disabled} aria-label={`Upload ${label} again`} title="Upload again" onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden />
        </button>
      ) : (
        <Button type="button" variant="outline" size="sm" loading={busy} disabled={disabled} aria-label={`Upload ${label}`} onClick={() => input.current?.click()}>
          {!busy && <Upload className="size-3.5" aria-hidden />}
          Upload
        </Button>
      )}
    </>
  );
}

function Item({ label, done, note, children }: { label: string; done: boolean; note?: string; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-2.5 py-1.5">
      {done ? <CircleCheck className="size-5 shrink-0 text-success" aria-label="Done" /> : <Circle className="size-5 shrink-0 text-warning" aria-label="Pending" />}
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm leading-snug", done ? "font-medium text-foreground" : "font-semibold text-foreground")}>{label}</span>
        {note && <span className="block truncate text-xs text-foreground-muted">{note}</span>}
      </span>
      {children}
    </li>
  );
}

const day = (moment: string) => new Date(moment).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/**
 * The card at the right of a student's page (2026-11-30, the owner's reference: "Today's summary"): how complete the record is, the
 * admission documents with a green tick for the ones received and **Upload** for the others (now or any time later), the details of the
 * record with **Add** for the missing ones, and the school's **Documents list** for whoever may choose it. A past year and a student who
 * has left are only looked at.
 */
export function StudentProfileCard({ student, readOnlyYear, onEdit }: { student: StudentDetail; readOnlyYear: boolean; onEdit: () => void }) {
  const can = useCan();
  const { push } = useToast();
  const res = useGetStudentProfileQuery(student.id);
  // The photo at the top of the page is the same one (one read between them).
  const photoRes = useGetStudentPhotoQuery(student.id);
  const [upload] = useUploadStudentFileMutation();
  const [remove] = useRemoveStudentFileMutation();
  const [savePhoto] = useSaveStudentPhotoMutation();
  const [download] = useDownloadSheetMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [removing, setRemoving] = useState<{ key: string; label: string } | null>(null);
  const mayChange = can("students.edit") && !readOnlyYear && student.status === "active";
  const profile = res.data?.data;

  if (!profile) {
    if (res.error) {
      return (
        <Card className="space-y-3 p-5 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the profile."}</p>
          <Button variant="outline" size="sm" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      );
    }
    return <Skeleton className="h-96 rounded-2xl" />;
  }

  const hasPhoto = photoRes.data ? !!photoRes.data.data.photo : profile.photo;
  const documentsDone = profile.documents.filter((d) => d.file).length + (hasPhoto ? 1 : 0);
  const documentsAll = profile.documents.length + 1;
  const detailsDone = profile.details.filter((d) => d.done).length;
  const detailsAll = profile.details.length;
  const percent = Math.floor(((documentsDone + detailsDone) * 100) / (documentsAll + detailsAll));
  const left = documentsAll + detailsAll - documentsDone - detailsDone;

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
    // A phone's photo of a paper is often bigger than the limit: drawn again smaller, still easy to read.
    const file = chosen.size > MAX_DOCUMENT_BYTES && chosen.type.startsWith("image/") ? await shrinkPicture(chosen, 2000, "image/jpeg", 0.85) : chosen;
    if (file.size > MAX_DOCUMENT_BYTES) {
      setProblem(`${label}: the file is bigger than 2 MB. Choose a smaller file.`);
      return;
    }
    const body = new FormData();
    body.append("document", file, chosen.name);
    await run(
      key,
      async () => {
        await upload({ id: student.id, key, body }).unwrap();
        push("success", `${label} uploaded`);
      },
      `${label} could not be uploaded. Please try again.`
    );
  }

  async function sendPhoto(chosen: File) {
    const small = await shrinkPhoto(chosen);
    if (small.size > MAX_PHOTO_BYTES) {
      setProblem("The photo is too big. Choose a smaller picture.");
      return;
    }
    await run("photo", () => savePhoto({ studentId: student.id, body: photoForm(small, chosen.name) }).unwrap(), "The photo could not be saved. Please try again.");
  }

  const toParents = () => document.getElementById("student-parents")?.scrollIntoView?.({ behavior: "smooth", block: "center" });

  return (
    <Card className="p-5" role="region" aria-label="Profile">
      <h2 className="text-section-heading">Profile</h2>
      <p className="text-xs text-foreground-muted">{left === 0 ? "Everything is in." : `${left} thing${left === 1 ? "" : "s"} still to do.`}</p>

      <ProfileRing percent={percent} />

      <dl className="space-y-1.5 text-sm">
        {[
          ["Documents", documentsDone, documentsAll],
          ["Details", detailsDone, detailsAll],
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

      <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
        <h3 className="text-sm font-bold text-foreground">Documents</h3>
        {can("students.settings") && !readOnlyYear && (
          <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-deep hover:underline" onClick={() => setChoosing(true)}>
            <ListChecks className="size-3.5" aria-hidden />
            Documents list
          </button>
        )}
      </div>
      <ul aria-label="Documents" className="divide-y divide-border/70">
        <Item label="Student photo" done={hasPhoto}>
          {mayChange && <Choose label="Student photo" accept="image/png,image/jpeg,image/webp" again={hasPhoto} busy={working === "photo"} disabled={working !== null} onFile={(f) => void sendPhoto(f)} />}
        </Item>
        {profile.documents.map((d) => (
          <Item key={d.key} label={d.label} done={!!d.file} note={d.file ? `Received ${day(d.file.uploadedAt)}` : undefined}>
            {d.file && (
              <button
                type="button"
                className={iconButton}
                aria-label={`Download ${d.label}`}
                title="Download"
                onClick={() => void run(d.key, () => download({ url: `/students/${student.id}/files/${d.key}`, fallbackName: d.file!.name }).unwrap(), "The file could not be downloaded.")}
              >
                <Download className="size-4" aria-hidden />
              </button>
            )}
            {mayChange && <Choose label={d.label} accept={ACCEPT} again={!!d.file} busy={working === d.key} disabled={working !== null} onFile={(f) => void sendDocument(d.key, d.label, f)} />}
            {d.file && mayChange && (
              <button
                type="button"
                className={cn(iconButton, "hover:text-danger")}
                disabled={working !== null}
                aria-label={`Remove ${d.label}`}
                title="Remove"
                onClick={() => setRemoving({ key: d.key, label: d.label })}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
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
        {profile.details.map((d) => (
          <Item key={d.key} label={d.label} done={d.done}>
            {!d.done && mayChange && (
              <Button type="button" variant="ghost" size="sm" aria-label={`Add ${d.label}`} onClick={d.key === "parentLogin" ? toParents : onEdit}>
                <Pencil className="size-3.5" aria-hidden />
                Add
              </Button>
            )}
          </Item>
        ))}
      </ul>

      {choosing && <DocumentListDialog onClose={() => setChoosing(false)} />}
      {removing && (
        <AskDialog
          title={`Remove ${removing.label}?`}
          icon={Trash2}
          confirmLabel="Remove"
          onClose={() => setRemoving(null)}
          onConfirm={() => void run(removing.key, () => remove({ id: student.id, key: removing.key }).unwrap(), "The file could not be removed.")}
        >
          <p>The file uploaded for {student.name} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
    </Card>
  );
}
