import type { ChaptersState, MyExamPaper } from "../types";

/** Whether a paper's chapters are written (docs/exams.md > Chapters of a paper). */
export type ChaptersStatus = "none" | "written";

export const CHAPTERS_STATUS_LABEL: Record<ChaptersStatus, string> = { none: "Not written", written: "Written" };

export const CHAPTERS_STATUS_TONE: Record<ChaptersStatus, "neutral" | "success"> = { none: "neutral", written: "success" };

/** Photos alone count too: the words are then "". */
export const chaptersStatus = (c: ChaptersState): ChaptersStatus => (c.approved === null ? "none" : "written");

export type PapersFilter = "all" | ChaptersStatus;

export const PAPERS_FILTER_OPTIONS: { value: PapersFilter; label: string }[] = [
  { value: "all", label: "All papers" },
  { value: "none", label: CHAPTERS_STATUS_LABEL.none },
  { value: "written", label: CHAPTERS_STATUS_LABEL.written },
];

/** The papers in the order they are sat (date, then time, then class), those of one status when a filter is chosen. */
export function filterPapers(papers: readonly MyExamPaper[], filter: PapersFilter): MyExamPaper[] {
  return papers
    .filter((p) => filter === "all" || chaptersStatus(p.chapters) === filter)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className, undefined, { numeric: true }));
}
