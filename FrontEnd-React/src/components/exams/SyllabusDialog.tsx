import { useState } from "react";
import { BookOpenText, Camera, FileText, Image, X } from "lucide-react";
import { useWriteExamChaptersMutation } from "../../redux/api/examsApi";
import type { ChapterFile, MyExamPaper } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { chipClass, fileWord } from "../../utils/diaryFiles";
import { DiaryPhotoPicker } from "../classwork/DiaryPhotoPicker";
import { AppModal, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";
import { SyllabusPart } from "./Syllabus";

const MAX_PHOTOS = 3;

const areaClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

/**
 * The syllabus of one of the teacher's papers (2026-12-10, the owner: "ek button do syllabus jis click krke mod m sylabbus dikh jaye jo jo
 * chapter likhe ho ... photo bhi", "2 baar aur edit kar paye", "koe cheez send to admin nhi"): the chapters and their photos, written and changed
 * here and saved at once, the changes counted by the server (`changesLeft`). With nothing written yet it opens ready to write.
 */
export function SyllabusDialog({ paper, onClose }: { paper: MyExamPaper; onClose: () => void }) {
  const [write, { isLoading }] = useWriteExamChaptersMutation();
  const { push } = useToast();
  const c = paper.chapters;
  const name = `${paper.subject.name} · ${paper.className}`;
  const id = `chapters-${paper.paperId}-${paper.classId}`;
  const writer = paper.canWriteChapters !== false;
  const canWrite = writer && c.changesLeft !== 0;
  const nothing = c.approved === null;
  const savedFiles = c.approvedFiles ?? [];

  const [draft, setDraft] = useState<{ text: string; kept: ChapterFile[]; added: File[] } | null>(nothing && canWrite ? { text: "", kept: [], added: [] } : null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = () => {
    if (nothing) return onClose();
    setDraft(null);
    setPicking(false);
    setError(null);
  };

  async function save() {
    if (!draft) return;
    const text = draft.text.trim();
    if (!text && draft.kept.length + draft.added.length === 0) return setError("Write the chapters or add a photo");
    setError(null);
    try {
      await write({ paperId: paper.paperId, classId: paper.classId, text, ...(savedFiles.length > 0 ? { keep: draft.kept.map((f) => f.id) } : {}), files: draft.added }).unwrap();
      push("success", "Chapters saved.");
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not save the chapters.");
    }
  }

  const left = c.changesLeft;
  const footer = draft ? (
    <>
      <Button variant="outline" onClick={stop} disabled={isLoading}>
        Cancel
      </Button>
      <Button loading={isLoading} onClick={() => void save()}>
        Save
      </Button>
    </>
  ) : canWrite ? (
    <Button onClick={() => setDraft({ text: c.approved ?? "", kept: savedFiles, added: [] })}>Change</Button>
  ) : undefined;

  const photos = draft ? draft.kept.length + draft.added.length : 0;

  return (
    <AppModal title={`Syllabus: ${name}`} icon={BookOpenText} busy={isLoading} onClose={onClose} footer={footer}>
      {draft ? (
        <div className="space-y-3">
          <label htmlFor={id} className="sr-only">{`Chapters of ${name}`}</label>
          <textarea id={id} className={areaClass} rows={4} maxLength={500} placeholder="Ch 1 to Ch 4, Poem: The Brook" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} autoFocus />
          <div className="flex flex-wrap items-center gap-2">
            {draft.kept.map((f, i) => (
              <Chip key={f.id} label={`${fileWord(f)} ${i + 1}`} pdf={f.contentType === "application/pdf"} onRemove={() => setDraft({ ...draft, kept: draft.kept.filter((k) => k.id !== f.id) })} />
            ))}
            {draft.added.map((f, i) => (
              <Chip key={`${f.name}-${i}`} label={f.name} pdf={f.type === "application/pdf"} onRemove={() => setDraft({ ...draft, added: draft.added.filter((x) => x !== f) })} />
            ))}
            {photos < MAX_PHOTOS && (
              <Button size="sm" variant="outline" onClick={() => setPicking((on) => !on)}>
                <Camera className="size-4" aria-hidden />
                Add photo
              </Button>
            )}
          </div>
          {picking && photos < MAX_PHOTOS && (
            <DiaryPhotoPicker
              onPick={(file) => {
                setDraft((now) => (now ? { ...now, added: [...now.added, file] } : now));
                setPicking(false);
              }}
            />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {c.approved !== null ? <SyllabusPart text={c.approved} files={c.approvedFiles} /> : <p className="text-sm text-foreground-muted">Not written yet</p>}
        </div>
      )}
      {writer && !nothing && left !== undefined && (
        <p className="text-xs font-semibold text-foreground-muted">{left === 0 ? "No more changes" : `${left} ${left === 1 ? "change" : "changes"} left`}</p>
      )}
      <ModalError message={error} />
    </AppModal>
  );
}

function Chip({ label, pdf, onRemove }: { label: string; pdf: boolean; onRemove: () => void }) {
  const Icon = pdf ? FileText : Image;
  return (
    <span className={chipClass}>
      <Icon className="size-4 text-primary" aria-hidden />
      <span className="max-w-40 truncate">{label}</span>
      <button type="button" aria-label={`Remove ${label}`} className="cursor-pointer text-foreground-muted hover:text-danger" onClick={onRemove}>
        <X className="size-4" aria-hidden />
      </button>
    </span>
  );
}
