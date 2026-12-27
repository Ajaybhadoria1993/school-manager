import { useEffect, useState } from "react";
import { Download, Eye } from "lucide-react";
import { useOpenFileMutation } from "../../../redux/api/studentsApi";
import { getApiError } from "../../../utils/apiErrors";
import { AppModal, ModalError } from "../../ui/AppModal";
import { Button } from "../../ui/Button";
import { Skeleton } from "../../ui/Skeleton";

/**
 * A student's paper in a window (2026-12-27, owner: "pehle preview, phir chahu to preview se hi download"): a picture is shown as it is, a
 * PDF in the browser's own viewer; Download saves the same file under its name. The file is read once when the window opens.
 */
export function FilePreviewDialog({ studentId, fileKey, side, label, fallbackName, onClose }: { studentId: string; fileKey: string; side: "front" | "back"; label: string; fallbackName: string; onClose: () => void }) {
  const [open, opening] = useOpenFileMutation();
  const [file, setFile] = useState<{ url: string; type: string; name: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown: string | null = null;
    let live = true;
    open({ url: `/students/${studentId}/files/${fileKey}`, params: side === "back" ? { side } : undefined, fallbackName })
      .unwrap()
      .then((got) => {
        if (!live) {
          URL.revokeObjectURL(got.url);
          return;
        }
        shown = got.url;
        setFile(got);
      })
      .catch((err) => live && setProblem(getApiError(err)?.message ?? "The file could not be opened."));
    return () => {
      live = false;
      if (shown) URL.revokeObjectURL(shown);
    };
  }, [open, studentId, fileKey, side, fallbackName]);

  function save() {
    if (!file) return;
    const link = document.createElement("a");
    link.href = file.url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  const isPicture = file?.type.startsWith("image/");
  const isPdf = file?.type === "application/pdf";
  return (
    <AppModal
      title={label}
      icon={Eye}
      size="lg"
      wide
      inlineHeader
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={save} disabled={!file}>
            <Download className="size-4" aria-hidden />
            Download
          </Button>
        </>
      }
    >
      {problem ? (
        <ModalError message={problem} />
      ) : !file || opening.isLoading ? (
        <Skeleton className="h-[60vh] rounded-xl" />
      ) : isPicture ? (
        <div className="flex max-h-[65vh] justify-center overflow-auto rounded-xl bg-surface-muted/50 p-2">
          <img src={file.url} alt={label} className="max-h-[62vh] max-w-full rounded-lg object-contain" />
        </div>
      ) : isPdf ? (
        <iframe title={label} src={file.url} className="h-[65vh] w-full rounded-xl border border-border" />
      ) : (
        <p className="text-sm text-foreground-muted">This kind of file cannot be shown here. Press Download to open it.</p>
      )}
    </AppModal>
  );
}
