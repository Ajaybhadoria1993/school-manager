import type { ExamClassRef, PaperChapters } from "../../types";

/**
 * The accepted chapters of a paper under its subject in a time table (docs/exams.md > Chapters of a paper): one line per class that has them
 * ("Class 5: Ch 1 to 4"), only the `classIds` shown when given; "Chapters: …" when there is one class. Nothing when none is accepted.
 */
export function PaperChaptersList({ paper, classIds }: { paper: { chapters?: PaperChapters[]; classes: ExamClassRef[] }; classIds?: string[] }) {
  const all = paper.chapters ?? [];
  const lines = classIds ? all.filter((c) => classIds.includes(c.classId)) : all;
  if (lines.length === 0) return null;
  const named = (classIds ?? paper.classes.map((c) => c.id)).length > 1;
  const nameOf = (id: string) => paper.classes.find((c) => c.id === id)?.name ?? "";
  return (
    <span className="mt-1 block space-y-0.5 text-xs text-foreground">
      {lines.map((c) => (
        <span key={c.classId} className="block whitespace-pre-line">
          {named && <span className="font-semibold">{`${nameOf(c.classId)}: `}</span>}
          <span className="text-foreground-muted">{named ? "" : "Chapters: "}</span>
          {c.text}
        </span>
      ))}
    </span>
  );
}
