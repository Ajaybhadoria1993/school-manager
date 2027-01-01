/** The rows of a printed date sheet (Exam timetable > Preview): a paper on its day, and an oral or a practical held apart from it on its own. */
import type { ExamPaper, ExamTimes } from "../types";
import { outOfText, partsText } from "./paperParts";
import { sittingsOf } from "./sittings";

/** What the preview needs of a paper: a saved one, or a row still being written. */
export type PreviewPaper = ExamTimes & Pick<ExamPaper, "id" | "classIds" | "date" | "subject" | "topic" | "parts" | "maxMarks" | "gradeOnly" | "chapters">;

export interface PreviewRow {
  key: string;
  date: string;
  subject: string;
  /** "Oral", when the row is a part held on another day or at its own time. */
  part: string | null;
  times: ExamTimes;
  marks: string;
  /** "Written 70 + Oral 30" under the marks. */
  split: string;
  syllabus: string[];
}

export function previewRows(papers: readonly PreviewPaper[], classId: string): PreviewRow[] {
  return papers
    .flatMap((p): PreviewRow[] => {
      const words = [p.topic?.trim(), p.chapters?.find((c) => c.classId === classId)?.text?.trim()].filter((w): w is string => !!w);
      return [
        {
          key: p.id,
          date: p.date,
          subject: p.subject.name,
          part: null,
          times: { startTime: p.startTime, endTime: p.endTime },
          marks: outOfText(p),
          split: p.parts?.length ? partsText(p.parts) : "",
          syllabus: [...new Set(words)],
        },
        ...sittingsOf(p).map((x): PreviewRow => ({ key: `${p.id}-${x.name}`, date: x.date, subject: p.subject.name, part: x.name, times: { startTime: x.startTime, endTime: x.endTime }, marks: x.max === null ? "Grade" : String(x.max), split: "", syllabus: [] })),
      ];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.times.startTime.localeCompare(b.times.startTime) || a.subject.localeCompare(b.subject));
}
