/**
 * The front desk's day when a teacher is away (2026-12-12, as on the website's Leave & arrangements): a free teacher for each of their periods and
 * for the class's attendance, in one window; and the answer to a leave a teacher or a staff member asked for. The server decides who is free.
 */
import { authedApi } from '@/core/network/apiClient';
import { clock12 } from '@/core/utils/dates';
import type { AskField, AskSpec } from '@/shared/ui/AskWindow';

interface FreeTeacher {
  id: string;
  name: string;
  /** Periods they have that day. */
  today: number;
  /** They have checked in. */
  in: boolean;
  full: boolean;
}

export interface AwayTeacher {
  teacher: { id: string; name: string };
  status: string;
  lessons: {
    classId: string;
    sectionId: string | null;
    label: string;
    period: number;
    start: string;
    subjectName: string;
    substitute: { id: string; name: string } | null;
    free: FreeTeacher[];
  }[];
  /** The classes they are the class teacher of: who takes the attendance. */
  attendance?: {
    classId: string;
    sectionId: string | null;
    label: string;
    cover: { id: string; name: string } | null;
    options: { id: string; name: string; period: number }[];
  }[];
}

export interface ArrangementDay {
  date: string;
  /** Today or a day to come; a day that is over is only read. */
  editable: boolean;
  holiday: string | null;
  away: AwayTeacher[];
}

export const canArrange = (day: ArrangementDay, a: AwayTeacher) =>
  day.editable &&
  a.status !== 'arrived' &&
  a.lessons.length + (a.attendance?.length ?? 0) > 0;

const freeWords = (t: FreeTeacher) =>
  [
    t.name,
    `${t.today} ${t.today === 1 ? 'period' : 'periods'} today`,
    t.in ? '' : 'not in yet',
    t.full ? 'full' : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** The one put in is always offered, though they are not free then any more (they have this period). */
const withCurrent = (
  now: { id: string; name: string } | null,
  options: { id: string; label: string }[],
) =>
  now && !options.some(o => o.id === now.id)
    ? [{ id: now.id, label: now.name }, ...options]
    : options;

export function askSubstitutes(day: ArrangementDay, a: AwayTeacher): AskSpec {
  const covers = a.attendance ?? [];
  const start: Record<string, string> = {};
  a.lessons.forEach((l, i) => {
    start[`lesson.${i}`] = l.substitute?.id ?? '';
  });
  covers.forEach((u, i) => {
    start[`cover.${i}`] = u.cover?.id ?? '';
  });
  const nobody = a.lessons.filter(l => l.free.length === 0 && !l.substitute);
  return {
    title: `Periods of ${a.teacher.name}`,
    note: nobody.length
      ? `No teacher is free for ${nobody
          .map(l => `${l.label}, Period ${l.period}`)
          .join('; ')}.`
      : undefined,
    start,
    fields: () => [
      ...a.lessons.flatMap((l, i): AskField[] =>
        nobody.includes(l)
          ? []
          : [
              {
                key: `lesson.${i}`,
                label: `P${l.period} ${clock12(l.start)} · ${l.label} · ${
                  l.subjectName
                }`,
                kind: 'choice',
                clearable: true,
                options: withCurrent(
                  l.substitute,
                  l.free.map(t => ({ id: t.id, label: freeWords(t) })),
                ),
              },
            ],
      ),
      ...covers.map(
        (u, i): AskField => ({
          key: `cover.${i}`,
          label: `Attendance of ${u.label}`,
          kind: 'choice',
          clearable: true,
          options: withCurrent(
            u.cover,
            u.options.map(t => ({
              id: t.id,
              label: `${t.name} · Period ${t.period}`,
            })),
          ),
        }),
      ),
    ],
    send: async ({ text }) => {
      // One after another: a teacher put in for a period is not free for another at the same time, and the server says so.
      for (const [i, l] of a.lessons.entries()) {
        const id = text[`lesson.${i}`];
        if (id !== start[`lesson.${i}`]) {
          await authedApi.put('/timetable/arrangements', {
            date: day.date,
            classId: l.classId,
            sectionId: l.sectionId,
            period: l.period,
            absentTeacherId: a.teacher.id,
            substituteTeacherId: id || null,
          });
          start[`lesson.${i}`] = id;
        }
      }
      for (const [i, u] of covers.entries()) {
        const id = text[`cover.${i}`];
        if (id !== start[`cover.${i}`]) {
          await authedApi.put('/timetable/arrangements/attendance', {
            date: day.date,
            classId: u.classId,
            sectionId: u.sectionId,
            absentTeacherId: a.teacher.id,
            coverTeacherId: id || null,
          });
          start[`cover.${i}`] = id;
        }
      }
    },
    done: 'Saved. The teachers put in are told.',
  };
}

export const askLeaveAnswer = (
  l: { id: string; name: string },
  status: 'approved' | 'declined',
): AskSpec => ({
  title: `${status === 'approved' ? 'Approve' : 'Decline'} the leave of ${
    l.name
  }?`,
  start: { note: '' },
  fields: () => [{ key: 'note', label: 'Note', kind: 'text', max: 300 }],
  send: ({ text }) =>
    authedApi.post(`/attendance/leaves/${l.id}/decide`, {
      status,
      note: text.note.trim() || null,
    }),
  save: status === 'approved' ? 'Approve' : 'Decline',
  done: status === 'approved' ? 'Leave approved' : 'Leave declined',
});
