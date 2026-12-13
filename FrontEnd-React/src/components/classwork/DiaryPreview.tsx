import { useState } from "react";
import { Eye, NotebookPen } from "lucide-react";
import type { DayDiaryItem, DiaryPart } from "../../types";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";
import { DiaryFileView } from "./DiaryFiles";

const PARTS: { part: DiaryPart; title: string }[] = [
  { part: "taught", title: "Class work" },
  { part: "homework", title: "Homework" },
];

/**
 * What was written, with its photos: behind a **Preview** button, so the cards stay short (2026-12-10, the owner; as in the app).
 * Nothing when nothing is written. `name` ends the button's spoken name ("Preview Class 8 Hindi").
 */
export function DiaryPreview({ item, classLabel, name }: { item: Pick<DayDiaryItem, "subjectName" | "chapters" | "entry">; classLabel: string; name: string }) {
  const [open, setOpen] = useState(false);
  const { entry } = item;
  if (!entry) return null;
  const files = entry.files ?? [];
  const at = item.chapters.findIndex((c) => c.id === entry.chapterId);
  if (!entry.taught && !entry.homework && files.length === 0 && at < 0) return null;

  return (
    <>
      <Button variant="outline" size="sm" aria-label={`Preview ${name}`} onClick={() => setOpen(true)}>
        <Eye className="size-4" aria-hidden />
        Preview
      </Button>
      {open && (
        <AppModal title={`${classLabel} · ${item.subjectName}`} icon={NotebookPen} onClose={() => setOpen(false)}>
          {PARTS.map(({ part, title }) => {
            const text = entry[part];
            const mine = files.filter((f) => f.part === part);
            const chapter = part === "taught" && at >= 0 ? `${at + 1}. ${item.chapters[at].name}` : null;
            if (!text && mine.length === 0 && !chapter) return null;
            return (
              <div key={part} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-foreground-muted">{title}</p>
                {chapter && <p className="text-sm font-semibold text-foreground">{chapter}</p>}
                {text && <p className="whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{text}</p>}
                {mine.map((f) => (
                  <DiaryFileView key={f.id} file={f} />
                ))}
              </div>
            );
          })}
        </AppModal>
      )}
    </>
  );
}
