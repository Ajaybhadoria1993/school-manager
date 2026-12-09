import { useEffect, useState } from "react";
import { FileText, ImagePlus, X } from "lucide-react";
import type { DiaryFile, DiaryPart } from "../../types";
import { chipClass, fileWord, MAX_FILES_PER_PART, PART_WORD } from "../../utils/diaryFiles";
import { Button } from "../ui/Button";

/** A small picture of a file chosen and not yet saved. */
function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (file.type === "application/pdf") return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return url ? <img alt="" src={url} className="size-7 rounded object-cover" /> : <FileText className="size-4 text-primary" aria-hidden />;
}

/**
 * The photos of one half in the Write window: the saved ones kept and the new ones chosen, each can be taken off, and Add photo while
 * there is room. Nothing goes to the server until Save.
 */
export function DiaryAttachments({
  part,
  saved,
  added,
  onAdd,
  onOpen,
  onRemoveSaved,
  onRemoveAdded,
  lockOf,
  closed = false,
}: {
  part: DiaryPart;
  saved: DiaryFile[];
  added: File[];
  onAdd: () => void;
  onOpen: (file: DiaryFile) => void;
  onRemoveSaved: (file: DiaryFile) => void;
  onRemoveAdded: (file: File) => void;
  /** A saved photo that is locked (docs/requests.md): what stands in place of its remove button (the Request button), or null when it may go. */
  lockOf?: (file: DiaryFile) => React.ReactNode | null;
  /** Nothing added or taken off any more (the homework of a day that is over): the photos only open. */
  closed?: boolean;
}) {
  const rows = [
    ...saved.map((f) => ({ key: f.id, contentType: f.contentType, saved: f, added: null })),
    ...added.map((f, i) => ({ key: `new-${i}-${f.name}`, contentType: f.type, saved: null, added: f })),
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {rows.map((r, i) => {
        const name = `${PART_WORD[part]} ${fileWord(r).toLowerCase()} ${i + 1}`;
        return (
          <span key={r.key} className={`${chipClass} py-1 pr-1`}>
            {r.added ? (
              <>
                <Preview file={r.added} />
                {`${fileWord(r)} ${i + 1}`}
              </>
            ) : (
              <button type="button" className="cursor-pointer underline underline-offset-4" aria-label={`Open ${name}`} onClick={() => onOpen(r.saved!)}>
                {`${fileWord(r)} ${i + 1}`}
              </button>
            )}
            {closed ? null : (r.saved && lockOf?.(r.saved)) || (
              <button
                type="button"
                className="grid size-7 cursor-pointer place-items-center rounded-md text-foreground-muted hover:bg-surface-muted hover:text-danger"
                aria-label={`Remove ${name}`}
                onClick={() => (r.added ? onRemoveAdded(r.added) : onRemoveSaved(r.saved!))}
              >
                <X className="size-4" aria-hidden />
              </button>
            )}
          </span>
        );
      })}
      {!closed && rows.length < MAX_FILES_PER_PART && (
        <Button type="button" variant="outline" size="sm" aria-label={`Add ${PART_WORD[part]} photo`} onClick={onAdd}>
          <ImagePlus className="size-4" aria-hidden />
          Add photo
        </Button>
      )}
    </div>
  );
}
