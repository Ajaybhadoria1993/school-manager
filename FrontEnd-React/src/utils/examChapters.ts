import type { ChaptersState, MyExamPaper } from "../types";

/** Where a paper's chapters stand, as the teacher reads it (docs/exams.md > Chapters of a paper). */
export type ChaptersStatus = "none" | "waiting" | "approved" | "declined";

export const CHAPTERS_STATUS_LABEL: Record<ChaptersStatus, string> = {
  none: "Not written",
  waiting: "Waiting for admin",
  approved: "Approved",
  declined: "Declined",
};

export const CHAPTERS_STATUS_TONE: Record<ChaptersStatus, "neutral" | "warning" | "success" | "danger"> = {
  none: "neutral",
  waiting: "warning",
  approved: "success",
  declined: "danger",
};

/** A change that is waiting comes first; a declined change over accepted chapters still reads Approved (the old chapters stand). */
export function chaptersStatus(c: ChaptersState): ChaptersStatus {
  if (c.waiting !== null) return "waiting";
  if (c.approved !== null) return "approved";
  return c.declined ? "declined" : "none";
}

export type PapersFilter = "all" | ChaptersStatus;

export const PAPERS_FILTER_OPTIONS: { value: PapersFilter; label: string }[] = [
  { value: "all", label: "All papers" },
  { value: "none", label: CHAPTERS_STATUS_LABEL.none },
  { value: "waiting", label: CHAPTERS_STATUS_LABEL.waiting },
  { value: "approved", label: CHAPTERS_STATUS_LABEL.approved },
  { value: "declined", label: CHAPTERS_STATUS_LABEL.declined },
];

/** The papers in the order they are sat (date, then time, then class), those of one status when a filter is chosen (Declined also finds a declined change over approved chapters). */
export function filterPapers(papers: readonly MyExamPaper[], filter: PapersFilter): MyExamPaper[] {
  return papers
    .filter((p) => filter === "all" || chaptersStatus(p.chapters) === filter || (filter === "declined" && p.chapters.waiting === null && p.chapters.declined !== null))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.className.localeCompare(b.className, undefined, { numeric: true }));
}
