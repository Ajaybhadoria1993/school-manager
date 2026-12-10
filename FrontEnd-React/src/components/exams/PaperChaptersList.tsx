import type { ExamClassRef, PaperChapters } from "../../types";
import { SyllabusButton } from "./Syllabus";

/**
 * The syllabus of a paper under its subject in a time table (docs/exams.md > Chapters of a paper): one **Syllabus** button, whose window
 * has the chapters and photos of each class that has them (only the `classIds` shown when given). Nothing when none is accepted.
 */
export function PaperChaptersList({ paper, classIds }: { paper: { subject: { name: string }; chapters?: PaperChapters[]; classes: ExamClassRef[] }; classIds?: string[] }) {
  const all = paper.chapters ?? [];
  const lines = classIds ? all.filter((c) => classIds.includes(c.classId)) : all;
  if (lines.length === 0) return null;
  const named = (classIds ?? paper.classes.map((c) => c.id)).length > 1;
  const nameOf = (id: string) => paper.classes.find((c) => c.id === id)?.name ?? "";
  return <SyllabusButton name={paper.subject.name} parts={lines.map((c) => ({ key: c.classId, label: named ? nameOf(c.classId) : undefined, text: c.text, files: c.files }))} />;
}
