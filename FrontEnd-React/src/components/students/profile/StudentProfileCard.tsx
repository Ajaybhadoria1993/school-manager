import { useState } from "react";
import { Eye, ListChecks, Pencil, Trash2 } from "lucide-react";
import { useCan } from "../../../hooks/useCan";
import { useChangeLock } from "../../../hooks/useChangeLock";
import { documentPart, isFresh, mayChangeNow, runKey } from "../../../utils/changeRequests";
import { diaryTime } from "../../../utils/diaryEdits";
import { LockedActions } from "../../requests/LockedActions";
import { useConfirmUpload } from "../../requests/useConfirmUpload";
import { useGetStudentPhotoQuery, useSaveStudentPhotoMutation } from "../../../redux/api/documentsApi";
import { useGetStudentProfileQuery, useRemoveStudentFileMutation, useUploadStudentFileMutation } from "../../../redux/api/studentsApi";
import type { StudentDetail, StudentFileInfo } from "../../../types";
import { getApiError } from "../../../utils/apiErrors";
import { cn } from "../../../utils/helpers";
import { documentForm, documentTooBig } from "../../../utils/documents";
import { MAX_PHOTO_BYTES, photoForm, shrinkPhoto } from "../../../utils/image";
import { Button, quietButtonClass } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { Skeleton } from "../../ui/Skeleton";
import { useToast } from "../../ui/toast-context";
import { AskDialog } from "../form/AskDialog";
import { Choose, DocumentRows, Item, iconButton, type Side } from "./ProfileParts";
import { ProfileRing } from "./ProfileRing";
import { DocumentListDialog } from "./DocumentListDialog";
import { FilePreviewDialog } from "./FilePreviewDialog";

/** The most the server takes for a document. A bigger picture is made smaller first; a bigger PDF is refused here, before it is sent. */
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/**
 * The card at the right of a student's page (2026-11-30, the owner's reference: "Today's summary"): how complete the record is, the
 * admission documents with a green tick for the ones received and **Upload** for the others (now or any time later), the details of the
 * record with **Add** for the missing ones, and the school's **Documents list** for whoever may choose it. A past year and a student who
 * has left are only looked at.
 */
export function StudentProfileCard({ student, readOnlyYear, onEdit }: { student: StudentDetail; readOnlyYear: boolean; /** A detail's Add: opens the part of the page that takes it (its key). */ onEdit: (key: string) => void }) {
  const can = useCan();
  const { push } = useToast();
  const res = useGetStudentProfileQuery(student.id);
  // The photo at the top of the page is the same one (one read between them).
  const photoRes = useGetStudentPhotoQuery(student.id);
  const [upload] = useUploadStudentFileMutation();
  const [remove] = useRemoveStudentFileMutation();
  const [savePhoto] = useSaveStudentPhotoMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [removing, setRemoving] = useState<{ key: string; label: string; side: Side } | null>(null);
  // The paper shown in the preview window (its Download is there: 2026-12-27, owner).
  const [previewing, setPreviewing] = useState<{ key: string; label: string; side: Side; name: string } | null>(null);
  const lock = useChangeLock(!!res.data?.data.documents.some((d) => d.file || d.back));
  const confirm = useConfirmUpload();
  const mayChange = can("students.edit") && !readOnlyYear && student.status === "active";
  // Whoever may only add students (the reception) gives the papers that have not come. A paper given is locked (docs/requests.md): changing or
  // removing it takes the school admin, or a request the admin accepted.
  const mayGive = can("students.add", "students.edit") && !readOnlyYear && student.status === "active";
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

  async function sendDocument(key: string, label: string, chosen: File, side: Side = "front") {
    const body = await documentForm(chosen);
    if (!body) {
      setProblem(documentTooBig(label, chosen));
      return;
    }
    await run(
      runKey(key, side),
      async () => {
        await upload({ id: student.id, key, body, side }).unwrap();
        lock.refresh();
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

  /** The buttons of one side of a paper: preview (with Download inside), upload (asked first), remove; or Request while it is locked. */
  function sideActions(key: string, label: string, side: Side, file: StudentFileInfo | null) {
    const target = { kind: "student_document" as const, targetId: student.id, part: documentPart(key, side) };
    // Their own paper, given less than 15 minutes ago: still theirs to change (2026-12-30); then the lock.
    const fresh = isFresh(file);
    const state = fresh ? "free" : lock.stateOf(target, !!file);
    const open = mayChangeNow(state);
    const busyKey = runKey(key, side);
    return (
      <>
        {file && (
          <button type="button" className={iconButton} aria-label={`Preview ${label}`} title="Preview" onClick={() => setPreviewing({ key, label, side, name: file.name })}>
            <Eye className="size-4" aria-hidden />
          </button>
        )}
        {file && mayGive && <LockedActions state={state} target={target} label={label} />}
        {fresh && file?.changeableUntil && <span className="text-[11px] font-semibold text-warning">{`Change till ${diaryTime(file.changeableUntil)}`}</span>}
        {mayGive && open && (
          <Choose label={label} accept={ACCEPT} again={!!file} busy={working === busyKey} disabled={working !== null} onFile={(f) => confirm.ask(label, () => void sendDocument(key, label, f, side))} />
        )}
        {file && mayGive && open && (
          <button type="button" className={cn(iconButton, "hover:text-danger")} disabled={working !== null} aria-label={`Remove ${label}`} title="Remove" onClick={() => setRemoving({ key, label, side })}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </>
    );
  }

  return (
    <Card className="p-5" role="region" aria-label="Profile">
      {/* The school's Documents list at the right of the heading (2026-12-27, owner), not down at the documents. */}
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-section-heading">Profile</h2>
        {can("students.settings") && !readOnlyYear && (
          <button type="button" className={quietButtonClass} onClick={() => setChoosing(true)}>
            <ListChecks className="size-3.5" aria-hidden />
            Documents list
          </button>
        )}
      </div>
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

      <div className="mt-5 border-t border-border pt-4">
        <h3 className="text-sm font-bold text-foreground">Documents</h3>
      </div>
      <ul aria-label="Documents" className="divide-y divide-border/70">
        <Item label="Student photo" done={hasPhoto}>
          {mayChange && <Choose feature="photoUpload" label="Student photo" accept="image/png,image/jpeg,image/webp" again={hasPhoto} busy={working === "photo"} disabled={working !== null} onFile={(f) => void sendPhoto(f)} />}
        </Item>
        {profile.documents.map((d) => (
          <DocumentRows key={d.key} label={d.label} front={d.file} back={d.back ?? null}>
            {(side, file, label) => sideActions(d.key, label, side, file)}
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
        {profile.details.map((d) => (
          <Item key={d.key} label={d.label} done={d.done}>
            {!d.done && mayChange && (
              <Button type="button" variant="ghost" size="sm" aria-label={`Add ${d.label}`} onClick={() => onEdit(d.key)}>
                <Pencil className="size-3.5" aria-hidden />
                Add
              </Button>
            )}
          </Item>
        ))}
      </ul>

      {choosing && <DocumentListDialog onClose={() => setChoosing(false)} />}
      {previewing && <FilePreviewDialog studentId={student.id} fileKey={previewing.key} side={previewing.side} label={previewing.label} fallbackName={previewing.name} onClose={() => setPreviewing(null)} />}
      {confirm.dialog}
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
                await remove({ id: student.id, key: removing.key, side: removing.side }).unwrap();
                lock.refresh();
              },
              "The file could not be removed."
            )
          }
        >
          <p>The file uploaded for {student.name} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
    </Card>
  );
}

