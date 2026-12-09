/**
 * Subject targets (docs/teaching-progress.md > Targets): the subject teacher
 * writes "how many chapters, by which date, when" for each subject; the class
 * teacher reads the other subjects of their class, the school every class. A
 * saved line is locked: a change needs the school admin's yes (a request).
 * The same words and rules as the website (FrontEnd-React/src/utils/targets.ts).
 */
import { shortDay } from '@/core/utils/dates';
import type { ChangeTarget } from '@/features/requests/model';

export type TargetWhen =
  | 'before_month_end'
  | 'month_end'
  | 'before_quarterly_exam'
  | 'before_half_yearly_exam'
  | 'before_annual_exam';

export interface TargetLine {
  id: string;
  chapters: number;
  by: string;
  when: TargetWhen;
}

export interface SubjectTargets {
  classId: string;
  sectionId: string | null;
  classLabel: string;
  subjectId: string;
  subjectName: string;
  teacherName: string | null;
  /** The signed-in teacher teaches it (and writes its targets). */
  mine: boolean;
  targetId: string | null;
  setBy: { name: string; at: string } | null;
  topicsDone: number;
  topicsTotal: number;
  lines: TargetLine[];
}

export interface TargetsList {
  classes: { classId: string; sectionId: string | null; label: string }[];
  rows: SubjectTargets[];
}

export const WHEN_LABEL: Record<TargetWhen, string> = {
  before_month_end: 'Before month end',
  month_end: 'Month end',
  before_quarterly_exam: 'Before quarterly exam',
  before_half_yearly_exam: 'Before half-yearly exam',
  before_annual_exam: 'Before annual exam',
};
export const WHEN_LIST = Object.keys(WHEN_LABEL) as TargetWhen[];

export const targetLock = (
  row: Pick<SubjectTargets, 'targetId'>,
): ChangeTarget => ({
  kind: 'subject_target',
  targetId: row.targetId ?? '',
  part: 'targets',
});

/** "4 chapters by 30 Sep". */
export const targetText = (line: Pick<TargetLine, 'chapters' | 'by'>) =>
  `${line.chapters} ${
    line.chapters === 1 ? 'chapter' : 'chapters'
  } by ${shortDay(line.by)}`;

/** "1 of 2 topics done", or null while the subject has no topics. */
export const topicsText = (
  row: Pick<SubjectTargets, 'topicsDone' | 'topicsTotal'>,
) =>
  row.topicsTotal === 0
    ? null
    : `${row.topicsDone} of ${row.topicsTotal} topics done`;

/** A line on screen: one saved (with its id) or a new one. */
export interface LineDraft {
  key: string;
  id?: string;
  chapters: string;
  by: string;
  when: TargetWhen | '';
}

export const draftOf = (row: Pick<SubjectTargets, 'lines'>): LineDraft[] =>
  row.lines.map(l => ({
    key: l.id,
    id: l.id,
    chapters: String(l.chapters),
    by: l.by,
    when: l.when,
  }));

/** Whether the draft changes or takes off a saved line. */
export const changesSaved = (
  row: Pick<SubjectTargets, 'lines'>,
  draft: LineDraft[],
) =>
  row.lines.some(l => {
    const now = draft.find(d => d.id === l.id);
    return (
      !now ||
      now.chapters !== String(l.chapters) ||
      now.by !== l.by ||
      now.when !== l.when
    );
  });

export const isChanged = (
  row: Pick<SubjectTargets, 'lines'>,
  draft: LineDraft[],
) => changesSaved(row, draft) || draft.some(d => !d.id);

/** The first thing missing in a line, or null when it can be saved. */
export function lineProblem(d: LineDraft): string | null {
  const n = Number(d.chapters);
  if (!d.chapters.trim() || !Number.isInteger(n) || n < 1 || n > 60) {
    return 'Enter 1 to 60 chapters';
  }
  if (!d.by) {
    return 'Choose the target date';
  }
  if (!d.when) {
    return 'Choose when';
  }
  return null;
}

export const linesOf = (draft: LineDraft[]) =>
  draft.map(d => ({
    ...(d.id ? { id: d.id } : {}),
    chapters: Number(d.chapters),
    by: d.by,
    when: d.when as TargetWhen,
  }));
