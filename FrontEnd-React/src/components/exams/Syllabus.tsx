import { useState } from "react";
import { BookOpenText } from "lucide-react";
import type { ChapterFile } from "../../types";
import { DiaryFileView } from "../classwork/DiaryFiles";
import { AppModal } from "../ui/AppModal";
import { Button } from "../ui/Button";

/** One syllabus: the chapters in words and their photos, under whose they are (a class), when that needs saying. */
export function SyllabusPart({ label, text, files }: { label?: string; text: string; files?: ChapterFile[] }) {
  return (
    <div className="space-y-2">
      {label && <p className="text-xs font-bold text-foreground-muted">{label}</p>}
      {text && <p className="whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{text}</p>}
      {files?.map((f) => <DiaryFileView key={f.id} file={f} from="syllabus" />)}
    </div>
  );
}

export interface SyllabusLine {
  key: string;
  label?: string;
  text: string;
  files?: ChapterFile[];
}

/**
 * What a paper is on, in a time table: a **Syllabus** button, not the words themselves (2026-12-10, the owner; as in the app), opening a
 * window with the topic, then the chapters and their photos. Nothing when there is neither.
 */
export function TopicButton({ name, topic, parts = [] }: { name: string; topic?: string | null; parts?: SyllabusLine[] }) {
  const [open, setOpen] = useState(false);
  if (!topic && parts.length === 0) return null;
  return (
    <span className="mt-1.5 block">
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <BookOpenText className="size-4" aria-hidden />
        Syllabus
      </Button>
      {open && (
        <AppModal title={`Syllabus: ${name}`} icon={BookOpenText} onClose={() => setOpen(false)}>
          {topic && <p className="whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">{topic}</p>}
          {parts.map((p) => (
            <SyllabusPart key={p.key} label={p.label} text={p.text} files={p.files} />
          ))}
        </AppModal>
      )}
    </span>
  );
}
