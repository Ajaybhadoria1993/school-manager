import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { useGetDocumentsQuery, useRemoveDocumentMutation, useUploadDocumentMutation } from "../../redux/api/profileApi";
import { useDownloadSheetMutation } from "../../redux/api/studentsApi";
import type { DocumentsBase } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { DOCUMENT_ACCEPT, documentForm } from "../../utils/documents";
import { cn } from "../../utils/helpers";
import { AskDialog } from "../students/form/AskDialog";
import { Choose, Item, iconButton, receivedOn } from "../students/profile/ProfileParts";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/**
 * One person's joining documents (docs/profiles.md), a green tick for each that has come and **Upload** for the others: on **My documents**,
 * and in the window a staff member's row opens. `mayChange`: upload; `mayRemove`: delete a file; `mayOpenFiles`: download.
 */
export function DocumentList({ base, personName, mayChange, mayRemove, mayOpenFiles }: { base: DocumentsBase; personName: string; mayChange: boolean; mayRemove: boolean; mayOpenFiles: boolean }) {
  const { push } = useToast();
  const res = useGetDocumentsQuery(base);
  const [upload] = useUploadDocumentMutation();
  const [remove] = useRemoveDocumentMutation();
  const [download] = useDownloadSheetMutation();
  const [working, setWorking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ key: string; label: string } | null>(null);
  const documents = res.data?.data.documents;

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

  async function send(key: string, label: string, chosen: File) {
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

  const busy = working !== null;

  return (
    <div>
      <p className="text-sm font-semibold text-foreground-muted">
        {documents.filter((d) => d.file).length} of {documents.length} uploaded
      </p>
      <ul aria-label="Documents" className="mt-1 divide-y divide-border/70">
        {documents.map((d) => {
          const file = d.file;
          return (
            <Item key={d.key} label={d.label} done={!!file} note={file ? `Received ${receivedOn(file.uploadedAt)}` : undefined}>
              {file && mayOpenFiles && (
                <button type="button" className={iconButton} aria-label={`Download ${d.label}`} title="Download" onClick={() => void run(d.key, () => download({ url: `${base}/${d.key}`, fallbackName: file.name }).unwrap(), "The file could not be downloaded.")}>
                  <Download className="size-4" aria-hidden />
                </button>
              )}
              {mayChange && <Choose label={d.label} accept={DOCUMENT_ACCEPT} again={!!file} busy={working === d.key} disabled={busy} onFile={(f) => void send(d.key, d.label, f)} />}
              {file && mayRemove && (
                <button type="button" className={cn(iconButton, "hover:text-danger")} disabled={busy} aria-label={`Remove ${d.label}`} title="Remove" onClick={() => setRemoving({ key: d.key, label: d.label })}>
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </Item>
          );
        })}
      </ul>
      {problem && (
        <p role="alert" className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">
          {problem}
        </p>
      )}
      {removing && (
        <AskDialog title={`Remove ${removing.label}?`} icon={Trash2} confirmLabel="Remove" onClose={() => setRemoving(null)} onConfirm={() => void run(removing.key, () => remove({ base, key: removing.key }).unwrap(), "The file could not be removed.")}>
          <p>The file uploaded for {personName} is deleted. It can be uploaded again.</p>
        </AskDialog>
      )}
    </div>
  );
}
