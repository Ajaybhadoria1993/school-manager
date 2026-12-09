/**
 * The teacher's own papers and their chapters (docs/exams.md > Chapters of a paper; mirrors FrontEnd-React/src/utils/examChapters.ts):
 * where each stands, and the rows of My exams > My papers grouped by it, the ones that need the teacher first.
 */
import type { Tone } from '@/core/theme/theme';
import { clock12 } from '@/core/utils/dates';
import { dot, fullDay } from '@/features/pages/format';
import type { PRow, PSection } from '@/features/pages/types';

export interface ChaptersState {
  approved: string | null;
  waiting: string | null;
  declined: { text: string; note: string | null } | null;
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
}

export type ChaptersStatus = 'none' | 'waiting' | 'approved' | 'declined';

export const CHAPTERS_STATUS: Record<
  ChaptersStatus,
  { label: string; tone: Tone }
> = {
  none: { label: 'Not written', tone: 'grey' },
  declined: { label: 'Declined', tone: 'red' },
  waiting: { label: 'Waiting for admin', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
};

/** A waiting change comes first; a declined change over accepted chapters still reads Approved (the old chapters stand). */
export function chaptersStatus(c: ChaptersState): ChaptersStatus {
  if (c.waiting !== null) return 'waiting';
  if (c.approved !== null) return 'approved';
  return c.declined ? 'declined' : 'none';
}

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
    title: name,
    sub: dot(
      fullDay(p.date),
      `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
      p.rooms.join(', '),
    ),
    tag: CHAPTERS_STATUS[status].label,
    tone: CHAPTERS_STATUS[status].tone,
    details: [
      ['Date', fullDay(p.date)],
      ['Time', `${clock12(p.startTime)} – ${clock12(p.endTime)}`],
      ['Come by', p.reportTime ? clock12(p.reportTime) : ''],
      ['Room', p.rooms.join(', ')],
      ['Holiday', p.holiday ?? ''],
      ['Chapters', c.approved ?? ''],
      ['Sent to admin', c.waiting ?? ''],
      [
        c.approved !== null ? 'Change declined' : 'Declined',
        c.waiting === null && c.declined ? c.declined.text : '',
      ],
      [
        'Admin said',
        c.waiting === null && c.declined?.note ? c.declined.note : '',
      ],
    ].filter(([, v]) => v) as [string, string][],
    chapters: {
      paperId: p.paperId,
      classId: p.classId,
      name,
      start: c.approved ?? c.declined?.text ?? '',
      hasApproved: c.approved !== null,
      waiting: c.waiting !== null,
    },
  };
}

/** My papers in four groups (Not written, Declined, Waiting for admin, Approved), each in the order the papers are sat; empty groups left out. */
export function paperSections(papers: MyExamPaper[]): PSection[] {
  const order: ChaptersStatus[] = ['none', 'declined', 'waiting', 'approved'];
  return order
    .map(status => ({
      title: CHAPTERS_STATUS[status].label,
      rows: papers
        .filter(p => chaptersStatus(p.chapters) === status)
        .sort(byTime)
        .map(paperRow),
    }))
    .filter(s => s.rows.length > 0);
}
