/**
 * The teacher's own papers and their chapters (docs/exams.md > Chapters of a paper; mirrors FrontEnd-React/src/utils/examChapters.ts):
 * written or not, and the rows of My exams > My papers grouped by that, the ones to write first.
 */
import type { Tone } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { dot, fullDay } from '@/features/pages/format';
import type { PRow, PSection } from '@/features/pages/types';
import { paperOver } from './timetableModel';

/** A saved photo (or PDF) of a syllabus. */
export interface ChapterFile {
  id: string;
  name: string;
  contentType: string;
}

export interface ChaptersState {
  /** The chapters; null while none were written, "" when only photos were. */
  approved: string | null;
  approvedFiles?: ChapterFile[];
  /** What a request to change them names; null while none were written. */
  id?: string | null;
  /** Until when the reader may still change them on their own (ISO); missing: a change takes the school admin. */
  changeableUntil?: string;
  /** When they were first written and last saved again (null: not since), and who saved them last; missing from an older server. */
  writtenAt?: string | null;
  changedAt?: string | null;
  writtenBy?: string | null;
}

export interface MyExamPaper {
  paperId: string;
  classId: string;
  className: string;
  subject: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  reportTime: string | null;
  holiday: string | null;
  rooms: string[];
  chapters: ChaptersState;
  /** False for a teacher of the subject who is not its main teacher and was not ticked to write them; missing from an older server. */
  canWriteChapters?: boolean;
}

export type ChaptersStatus = 'none' | 'written';

export const CHAPTERS_STATUS: Record<
  ChaptersStatus,
  { label: string; tone: Tone }
> = {
  none: { label: 'Not written', tone: 'grey' },
  written: { label: 'Written', tone: 'green' },
};

/** Photos alone count too: the words are then ''. */
export const chaptersStatus = (c: ChaptersState): ChaptersStatus =>
  c.approved === null ? 'none' : 'written';

const byTime = (a: MyExamPaper, b: MyExamPaper) =>
  a.date.localeCompare(b.date) ||
  a.startTime.localeCompare(b.startTime) ||
  a.className.localeCompare(b.className, undefined, { numeric: true });

export function paperRow(p: MyExamPaper): PRow {
  const status = chaptersStatus(p.chapters);
  const c = p.chapters;
  const name = `${p.subject.name} · ${p.className}`;
  return {
    id: `${p.paperId}-${p.classId}`,
    // One class at a time: the chip of its class shows it.
    only: { class: p.classId },
    title: name,
    sub: dot(
      fullDay(p.date),
      `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
      p.rooms.join(', '),
    ),
    // Held already: that is what matters then, not whether its syllabus is still to write.
    tag: paperOver(p) ? 'Over' : CHAPTERS_STATUS[status].label,
    tone: paperOver(p) ? 'green' : CHAPTERS_STATUS[status].tone,
    details: [
      ['Date', fullDay(p.date)],
      ['Time', `${clock12(p.startTime)} – ${clock12(p.endTime)}`],
      ['Come by', p.reportTime ? clock12(p.reportTime) : ''],
      ['Room', p.rooms.join(', ')],
      ['Holiday', p.holiday ?? ''],
    ].filter(([, v]) => v) as [string, string][],
    // The chapters themselves are behind the card's Preview button (exams/ui/PaperCard).
    chapters: {
      paperId: p.paperId,
      classId: p.classId,
      name,
      state: c,
      canWrite: p.canWriteChapters !== false,
    },
  };
}

/**
 * My papers in groups: Not written, Written, and last the ones already held (Over, 2026-12-31), each in the order the papers are sat; an empty
 * group is left out.
 */
export function paperSections(papers: MyExamPaper[]): PSection[] {
  const order: ChaptersStatus[] = ['none', 'written'];
  const toCome = papers.filter(p => !paperOver(p));
  return order
    .map(status => ({
      title: CHAPTERS_STATUS[status].label,
      rows: toCome
        .filter(p => chaptersStatus(p.chapters) === status)
        .sort(byTime)
        .map(paperRow),
    }))
    .concat({
      title: 'Over',
      rows: papers
        .filter(p => paperOver(p))
        .sort(byTime)
        .map(paperRow),
    })
    .filter(s => s.rows.length > 0);
}
