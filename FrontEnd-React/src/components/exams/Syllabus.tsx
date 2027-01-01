import { useState } from "react";
import { BookOpenText, Image as ImageIcon } from "lucide-react";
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

/**
 * The same, read in the table itself (2026-12-31, the owner, for the school's Exam timetable: "button ki jagah syllabus direct show karo, jitna bhi
 * content hai"): every word of it, wrapped. Only its photos stay behind a button, since each is a page of its own.
 */
export function SyllabusWords({ name, topic, text, files = [] }: { name: string; topic?: string | null; text?: string; files?: ChapterFile[] }) {
  const [open, setOpen] = useState(false);
  const words = [...new Set([topic?.trim(), text?.trim()])].filter((w): w is string => !!w);
  const kind = files.some((f) => f.contentType === "application/pdf") ? "file" : "photo";
  if (words.length === 0 && files.length === 0) return <span className="text-foreground-muted">–</span>;
  return (
    <div className="space-y-1.5">
      {words.map((w) => (
        <p key={w} className="whitespace-pre-line text-sm text-foreground [overflow-wrap:anywhere]">
          {w}
        </p>
      ))}
      {files.length > 0 && (
        <Button size="sm" variant="outline" aria-label={`Syllabus photos of ${name}`} onClick={() => setOpen(true)}>
          <ImageIcon className="size-4" aria-hidden />
          {files.length === 1 ? `1 ${kind}` : `${files.length} ${kind}s`}
        </Button>
      )}
      {open && (
        <AppModal title={`Syllabus: ${name}`} icon={BookOpenText} onClose={() => setOpen(false)}>
          <SyllabusPart text="" files={files} />
        </AppModal>
      )}
    </div>
  );
}
