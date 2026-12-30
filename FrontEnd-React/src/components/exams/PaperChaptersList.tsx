import type { ExamClassRef, PaperChapters } from "../../types";
import { TopicButton } from "./Syllabus";

/**
 * The topic of a paper under its subject in a time table (docs/exams.md > Chapters of a paper): one **Syllabus** button, whose window has
 * the topic and the chapters and photos of each class that has them (only the `classIds` shown when given). Nothing when there is neither.
 */
export function PaperChaptersList({ paper, classIds }: { paper: { subject: { name: string }; topic?: string | null; chapters?: PaperChapters[]; classes: ExamClassRef[] }; classIds?: string[] }) {
  const all = paper.chapters ?? [];
  const lines = classIds ? all.filter((c) => classIds.includes(c.classId)) : all;
  const named = (classIds ?? paper.classes.map((c) => c.id)).length > 1;
  const nameOf = (id: string) => paper.classes.find((c) => c.id === id)?.name ?? "";
  return <TopicButton name={paper.subject.name} topic={paper.topic} parts={lines.map((c) => ({ key: c.classId, label: named ? nameOf(c.classId) : undefined, text: c.text, files: c.files }))} />;
}
