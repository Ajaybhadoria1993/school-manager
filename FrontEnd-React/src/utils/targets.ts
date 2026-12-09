import type { ChangeTarget, SubjectTargets, TargetLine, TargetWhen } from "../types";
import { shortDay } from "./calendar";

/**
 * Subject targets (docs/teaching-progress.md > Targets): the subject teacher writes "how many chapters, by which date, when". A line once
 * saved is locked: the request that opens it names the subject's targets as one thing.
 */
export const WHEN_LABEL: Record<TargetWhen, string> = {
  before_month_end: "Before month end",
  month_end: "Month end",
  before_quarterly_exam: "Before quarterly exam",
  before_half_yearly_exam: "Before half-yearly exam",
  before_annual_exam: "Before annual exam",
};
export const WHEN_OPTIONS = (Object.keys(WHEN_LABEL) as TargetWhen[]).map((value) => ({ value, label: WHEN_LABEL[value] }));

export const targetLock = (row: Pick<SubjectTargets, "targetId">): ChangeTarget => ({ kind: "subject_target", targetId: row.targetId ?? "", part: "targets" });

/** "4 chapters by 30 Sep". */
export const targetText = (line: Pick<TargetLine, "chapters" | "by">) => `${line.chapters} ${line.chapters === 1 ? "chapter" : "chapters"} by ${shortDay(line.by)}`;

/** "1 of 2 topics done", or null while the subject has no topics. */
export const topicsText = (row: Pick<SubjectTargets, "topicsDone" | "topicsTotal">) => (row.topicsTotal === 0 ? null : `${row.topicsDone} of ${row.topicsTotal} topics done`);

/** A line on screen: one saved (with its id) or a new one; chapters is what was typed. */
export interface LineDraft {
  key: string;
  id?: string;
  chapters: string;
  by: string;
  when: TargetWhen | "";
}

export const draftOf = (row: Pick<SubjectTargets, "lines">): LineDraft[] => row.lines.map((l) => ({ key: l.id, id: l.id, chapters: String(l.chapters), by: l.by, when: l.when }));

/** Whether the draft changes or takes off a line saved before (that needs the admin's yes). */
export function changesSaved(row: Pick<SubjectTargets, "lines">, draft: LineDraft[]): boolean {
  return row.lines.some((l) => {
    const now = draft.find((d) => d.id === l.id);
    return !now || now.chapters !== String(l.chapters) || now.by !== l.by || now.when !== l.when;
  });
}

/** Whether anything differs from what is saved. */
export const isChanged = (row: Pick<SubjectTargets, "lines">, draft: LineDraft[]) => changesSaved(row, draft) || draft.some((d) => !d.id);

/** The first thing missing in a line, or null when it can be saved. */
export function lineProblem(d: LineDraft): string | null {
  const n = Number(d.chapters);
  if (!d.chapters.trim() || !Number.isInteger(n) || n < 1 || n > 60) return "Enter 1 to 60 chapters";
  if (!d.by) return "Choose the target date";
  if (!d.when) return "Choose when";
  return null;
}

/** What the server keeps. */
export const linesOf = (draft: LineDraft[]) => draft.map((d) => ({ ...(d.id ? { id: d.id } : {}), chapters: Number(d.chapters), by: d.by, when: d.when as TargetWhen }));
