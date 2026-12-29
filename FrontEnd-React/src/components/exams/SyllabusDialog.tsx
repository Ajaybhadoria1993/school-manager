import { useState } from "react";
import { BookOpenText, Camera, FileText, Image, X } from "lucide-react";
import { useWriteExamChaptersMutation } from "../../redux/api/examsApi";
import type { ChapterFile, MyExamPaper } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { chipClass, fileWord } from "../../utils/diaryFiles";
import { DiaryPhotoPicker } from "../classwork/DiaryPhotoPicker";
import { useConfirmUpload } from "../requests/useConfirmUpload";
import { AppModal, CancelButton, ModalError } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { useToast } from "../ui/toast-context";

const MAX_PHOTOS = 3;

const areaClass =
  "w-full rounded-lg border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-[#94a3b8] focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15";

/**
 * Writing the syllabus of one of the teacher's papers: the chapters and their photos, opened by the card's **Write syllabus** or **Change** and saved
 * at once, after "Are you sure?" (docs/requests.md: 15 minutes to change them, then a request). `onSaved`: an accepted request is used up now.
 */
export function SyllabusDialog({ paper, onSaved, onClose }: { paper: MyExamPaper; onSaved: () => void; onClose: () => void }) {
  const [write, { isLoading }] = useWriteExamChaptersMutation();
  const { push } = useToast();
  const c = paper.chapters;
  const name = `${paper.subject.name} · ${paper.className}`;
  const id = `chapters-${paper.paperId}-${paper.classId}`;
  const savedFiles = c.approvedFiles ?? [];

  const [draft, setDraft] = useState<{ text: string; kept: ChapterFile[]; added: File[] }>({ text: c.approved ?? "", kept: savedFiles, added: [] });
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirmUpload();

  const text = draft.text.trim();

  function submit() {
    if (!text && draft.kept.length + draft.added.length === 0) return setError("Write the syllabus or add a photo");
    setError(null);
    confirm.ask("the syllabus and its photos", () => void save(), true);
  }

  async function save() {
    try {
      await write({ paperId: paper.paperId, classId: paper.classId, text, ...(savedFiles.length > 0 ? { keep: draft.kept.map((f) => f.id) } : {}), files: draft.added }).unwrap();
      push("success", "Exam syllabus saved.");
      onSaved();
      onClose();
    } catch (err) {
      setError(getApiError(err)?.message ?? "Could not save the exam syllabus.");
    }
  }

  const photos = draft.kept.length + draft.added.length;

  return (
    <AppModal
      title={`Syllabus: ${name}`}
      icon={BookOpenText}
      busy={isLoading}
      onClose={onClose}
      footer={
        <>
          <CancelButton onClose={onClose} disabled={isLoading} />
          <Button loading={isLoading} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label htmlFor={id} className="sr-only">{`Exam syllabus of ${name}`}</label>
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
              setDraft((now) => ({ ...now, added: [...now.added, file] }));
              setPicking(false);
            }}
          />
        )}
      </div>
      <ModalError message={error} />
      {confirm.dialog}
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
