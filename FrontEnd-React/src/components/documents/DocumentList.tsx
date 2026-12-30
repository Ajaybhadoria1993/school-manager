import { useState } from "react";
import { useChangeLock } from "../../hooks/useChangeLock";
import { documentPart, isFresh, mayChangeNow, runKey } from "../../utils/changeRequests";
import { diaryTime } from "../../utils/diaryEdits";
import { LockedActions } from "../requests/LockedActions";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { Download, Trash2 } from "lucide-react";
import { useGetDocumentsQuery, useRemoveDocumentMutation, useUploadDocumentMutation } from "../../redux/api/profileApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { DocumentsBase, PersonDocument } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { DOCUMENT_ACCEPT, documentForm, documentTooBig } from "../../utils/documents";
import { cn } from "../../utils/helpers";
import { AskDialog } from "../students/form/AskDialog";
import { Choose, DocumentRows, iconButton, type Side } from "../students/profile/ProfileParts";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/**
 * One person's joining documents (docs/profiles.md), a green tick for each that has come and **Upload** for the others: on **My documents**, each
 * with its optional back side. `mayChange`: upload; `mayRemove`: delete a file; `mayOpenFiles`:
 * download. A file given is locked (docs/requests.md): changing or removing it takes the school admin, or a request the admin accepted.
 */
export function DocumentList({ base, personName, mayChange, mayRemove, mayOpenFiles }: { base: DocumentsBase; personName: string; mayChange: boolean; mayRemove: boolean; mayOpenFiles: boolean }) {
  const { push } = useToast();
  const res = useGetDocumentsQuery(base);
  const [upload] = useUploadDocumentMutation();
  const [remove] = useRemoveDocumentMutation();
  const [download] = useDownloadSheetMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ key: string; label: string; side: Side } | null>(null);
  const lock = useChangeLock(!!res.data?.data.requestTarget && !!res.data.data.documents.some((d) => d.file || d.back));
  const confirm = useConfirmUpload();
  const documents = res.data?.data.documents;
  const requestTarget = res.data?.data.requestTarget ?? null;

  if (!documents) {
    if (res.error) {
      return (
        <div className="space-y-3 py-6 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the documents."}</p>
          <Button variant="outline" size="sm" onClick={() => res.refetch()}>
            Try again
          </Button>
        </div>
      );
    }
    return <Skeleton className="h-64 rounded-2xl" />;
  }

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

  async function send(key: string, label: string, chosen: File, side: Side) {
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

  const busy = working !== null;

  /** The buttons of one side of a paper: download, upload (asked first), remove; or Request while it is locked. */
  function sideActions(key: string, label: string, side: Side, file: PersonDocument["file"]) {
    const target = { kind: "person_document" as const, targetId: requestTarget ?? "", part: documentPart(key, side) };
    // Their own paper, given less than 15 minutes ago: still theirs to change (2026-12-30); then the lock.
    const fresh = isFresh(file);
    const state = requestTarget && !fresh ? lock.stateOf(target, !!file) : "free";
    const open = mayChangeNow(state);
    const busyKey = runKey(key, side);
    return (
      <>
        {file && mayOpenFiles && (
          <button type="button" className={iconButton} aria-label={`Download ${label}`} title="Download" onClick={() => void run(busyKey, () => download({ url: `${base}/${key}`, params: side === "back" ? { side } : undefined, fallbackName: file.name }).unwrap(), "The file could not be downloaded.")}>
            <Download className="size-4" aria-hidden />
          </button>
        )}
        {file && mayChange && <LockedActions state={state} target={target} label={label} />}
        {fresh && file?.changeableUntil && <span className="text-[11px] font-semibold text-warning">{`Change till ${diaryTime(file.changeableUntil)}`}</span>}
        {mayChange && open && <Choose label={label} accept={DOCUMENT_ACCEPT} again={!!file} busy={working === busyKey} disabled={busy} onFile={(f) => confirm.ask(label, () => void send(key, label, f, side))} />}
        {file && mayRemove && open && (
          <button type="button" className={cn(iconButton, "hover:text-danger")} disabled={busy} aria-label={`Remove ${label}`} title="Remove" onClick={() => setRemoving({ key, label, side })}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </>
    );
  }

  return (
    <div>
      <p className="text-sm font-semibold text-foreground-muted">
        {documents.filter((d) => d.file).length} of {documents.length} uploaded
      </p>
      <ul aria-label="Documents" className="mt-1 divide-y divide-border/70">
        {documents.map((d) => (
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
      {removing && (
        <AskDialog title={`Remove ${removing.label}?`} icon={Trash2} confirmLabel="Remove" onClose={() => setRemoving(null)} onConfirm={() =>
            void run(
              runKey(removing.key, removing.side),
              async () => {
                await remove({ base, key: removing.key, side: removing.side }).unwrap();
                lock.refresh();
              },
              "The file could not be removed."
            )
          }
        >
          <p>The file uploaded for {personName} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
      {confirm.dialog}
    </div>
  );
}
