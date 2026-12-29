/**
 * The school marks a teacher's or a staff member's day (2026-12-26 on the website, the app 2026-12-28): the reception marks the ones who did not
 * use the app or the QR. Only one day, only for whoever has `attendance.markPeople` (the school admin and the principal always). P and H are on
 * time with no "came at"; L is "came now" (today only); A, H and Lv ask the reason first, and a leave its first and last day. A day the person
 * marked themselves cannot be changed here. Undo takes the school's last mark of the day back. The server checks everything again.
 */
import { authedApi } from '@/core/network/apiClient';
import type { AskSpec } from '@/shared/ui/AskWindow';
import type { Mark } from './model';

export type PersonKind = 'teacher' | 'staff';

/** What the strip under a person's name needs (PRow.personMarks). */
export interface PersonMarks {
  kind: PersonKind;
  id: string;
  name: string;
  date: string;
  today: string;
  /** The mark on the books (late lights P too); null when nothing is marked yet. */
  lit: Mark | null;
  /** They marked it themselves (the app, the QR): shown, not changed. */
  own: boolean;
  canUndo: boolean;
  /** The reason given (the school's note, or why they left early). */
  reason: string | null;
}

/** A day with nothing to mark: school is shut for them, they were not on the books yet, or it has not come. */
const NOTHING_TO_MARK = ['off', 'holiday', 'before', 'added_late', 'upcoming'];

const MARKS: readonly Mark[] = [
  'present',
  'absent',
  'late',
  'half_day',
  'leave',
];

/** The website's reasons (ReasonPicker). */
export const PERSON_REASONS: Record<
  'absent' | 'half_day' | 'leave',
  readonly string[]
> = {
  absent: [
    'Sick / fever',
    'Family function',
    'Out of town',
    'Family emergency',
  ],
  half_day: [
    'Went home sick',
    'Family work',
    'Doctor visit',
    'Left after lunch',
  ],
  leave: [
    'Sick / fever',
    'Family function',
    'Out of town',
    'Family emergency',
    'Medical appointment',
  ],
};

/** An absence or a half day nobody gave a reason for: nothing is saved. */
export const NOT_INFORMED = 'Not informed';

const WORD: Record<Mark, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  half_day: 'Half day',
  leave: 'Leave',
};

export interface SheetRecord {
  status: string;
  source?: 'self' | 'school' | null;
  canUndo?: boolean;
  note?: string | null;
  leftReason?: string | null;
}

/** The strip of one person's day, or null when the day has nothing to mark. */
export function personMarksOf(
  kind: PersonKind,
  person: { id: string; name: string },
  record: SheetRecord | undefined,
  date: string,
  today: string,
): PersonMarks | null {
  if (!record || NOTHING_TO_MARK.includes(record.status)) {
    return null;
  }
  // Lit only when there is a mark on the books (an absence worked out after school ended is not one yet).
  const lit =
    record.source && (MARKS as readonly string[]).includes(record.status)
      ? (record.status as Mark)
      : null;
  return {
    kind,
    id: person.id,
    name: person.name,
    date,
    today,
    lit,
    own: record.source === 'self',
    canUndo: !!record.canUndo,
    reason: record.note?.trim() || record.leftReason?.trim() || null,
  };
}

/** The buttons the strip shows: Late only today (it means "came now"), or when it is the mark already. */
export const marksShown = (p: PersonMarks): Mark[] =>
  MARKS.filter(m => m !== 'late' || p.date === p.today || p.lit === 'late');

/** Late lights Present too. */
export const isLit = (lit: Mark | null, mark: Mark) =>
  lit === mark || (lit === 'late' && mark === 'present');

export const asksFirst = (
  mark: Mark,
): mark is 'absent' | 'half_day' | 'leave' =>
  mark === 'absent' || mark === 'half_day' || mark === 'leave';

const path = (p: Pick<PersonMarks, 'kind' | 'id'>) =>
  `/attendance/${p.kind === 'teacher' ? 'teachers' : 'staff'}/${p.id}/day`;

/** What a tap sends: P and H are on time with no "came at"; L is "came now"; A and Lv as they are. */
export function markBody(
  mark: Mark,
  date: string,
  details: { note?: string; toDate?: string } = {},
) {
  const base =
    mark === 'present'
      ? { status: 'present', noTime: true }
      : mark === 'late'
      ? { status: 'present' }
      : mark === 'half_day'
      ? { status: 'half_day', noTime: true }
      : { status: mark };
  return {
    ...base,
    date,
    ...(details.note ? { note: details.note } : {}),
    ...(details.toDate && details.toDate !== date
      ? { toDate: details.toDate }
      : {}),
  };
}

/** P or L: saved at once. */
export const sendMark = (
  p: PersonMarks,
  mark: 'present' | 'late',
): Promise<unknown> => authedApi.put(path(p), markBody(mark, p.date));

export const undoMark = (p: PersonMarks): Promise<unknown> =>
  authedApi.post(`${path(p)}/undo`, { date: p.date });

/** A, H or Lv: the reason first (Absent and Half day may be Not informed, a leave needs one), and for a leave its days. */
export function askMark(
  p: PersonMarks,
  mark: 'absent' | 'half_day' | 'leave',
): AskSpec {
  const leave = mark === 'leave';
  return {
    title: `${WORD[mark]}: ${p.name}`,
    start: { note: '', date: p.date, toDate: p.date },
    fields: () => [
      ...(leave
        ? [
            { key: 'date', label: 'From', kind: 'date' as const },
            { key: 'toDate', label: 'To', kind: 'date' as const },
          ]
        : []),
      {
        key: 'note',
        label: 'Reason',
        kind: 'text' as const,
        max: 300,
        picks: [...PERSON_REASONS[mark], ...(leave ? [] : [NOT_INFORMED])],
      },
    ],
    check: ({ text }) => ({
      note:
        leave && !text.note.trim()
          ? 'Write the reason of the leave'
          : undefined,
      date: leave && !text.date ? 'Choose the first day' : undefined,
      toDate:
        leave && (!text.toDate || text.toDate < text.date)
          ? 'The last day cannot be before the first'
          : undefined,
    }),
    send: ({ text }) => {
      const typed = text.note.trim();
      const note = typed && typed !== NOT_INFORMED ? typed : undefined;
      const date = leave ? text.date : p.date;
      return authedApi.put(
        path(p),
        markBody(mark, date, { note, toDate: leave ? text.toDate : undefined }),
      );
    },
    save: 'Save',
    done: `${WORD[mark]} saved`,
  };
}
