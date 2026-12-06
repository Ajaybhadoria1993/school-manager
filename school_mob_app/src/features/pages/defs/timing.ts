/** School timings, class timetables and the daily class work (Academics menu). */
import { chatTime, clock12, initialsOf } from '@/core/utils/dates';
import { dot, plural, timeRange, weekdays } from '../format';
import { read } from '../http';
import type { DiaryFile } from '@/features/classwork/model';
import type { PageDef, PRow } from '../types';

interface Schedule {
  id: string;
  name: string;
  days: number[];
  periods: number;
  slots: { kind: string; label: string; start: string; end: string }[];
}

export const timings: PageDef = {
  title: 'School timings',
  area: 'timetable',
  async load() {
    const { items } = await read<{ items: Schedule[] }>('/timetable/schedules');
    return {
      sections: [
        {
          empty: 'No timing is set yet.',
          rows: items.map(s => {
            const first = s.slots[0];
            const last = s.slots[s.slots.length - 1];
            return {
              id: s.id,
              title: s.name,
              sub: dot(
                weekdays(s.days),
                plural(s.periods, 'period'),
                first && last ? timeRange(first.start, last.end) : '',
              ),
              details: s.slots.map(
                slot =>
                  [slot.label, timeRange(slot.start, slot.end)] as [
                    string,
                    string,
                  ],
              ),
            };
          }),
        },
      ],
    };
  },
};

interface Overview {
  academicYear: { name: string } | null;
  summary: {
    units: number;
    published: number;
    draft: number;
    none: number;
  };
  units: {
    classId: string;
    sectionId: string | null;
    label: string;
    subjects: number;
    filled: number;
    total: number;
    withoutTeacher: number;
    status: 'none' | 'draft' | 'published';
    errors: number;
    warnings: number;
  }[];
}

export const timetables: PageDef = {
  title: 'Class timetables',
  area: 'timetable',
  tabs: [
    { key: 'all', label: 'All' },
    { key: 'published', label: 'Published' },
    { key: 'draft', label: 'Draft' },
    { key: 'none', label: 'Not made' },
  ],
  search: 'Search classes',
  async load({ tab }) {
    const o = await read<Overview>('/timetable/overview', { status: tab });
    return {
      note: o.academicYear ? `Academic year ${o.academicYear.name}` : undefined,
      stats: [
        { value: o.summary.published, label: 'Published', tone: 'green' },
        { value: o.summary.draft, label: 'Draft', tone: 'amber' },
        { value: o.summary.none, label: 'Not made', tone: 'grey' },
      ],
      sections: [
        {
          empty: 'No class here.',
          rows: o.units.map(u => ({
            id: `${u.classId}-${u.sectionId ?? ''}`,
            title: u.label,
            sub: dot(
              plural(u.subjects, 'subject'),
              u.total ? `${u.filled} of ${u.total} periods filled` : '',
              u.withoutTeacher ? `${u.withoutTeacher} without teacher` : '',
            ),
            tag:
              u.status === 'published'
                ? 'Published'
                : u.status === 'draft'
                ? 'Draft'
                : 'Not made',
            tone:
              u.status === 'published'
                ? 'green'
                : u.status === 'draft'
                ? 'amber'
                : 'grey',
            details:
              u.errors || u.warnings
                ? ([
                    ['Clashes', String(u.errors)],
                    ['Warnings', String(u.warnings)],
                  ] as [string, string][])
                : [],
          })),
        },
      ],
    };
  },
};

interface DayDiary {
  holiday: string | null;
  items: {
    classId: string;
    sectionId: string | null;
    classLabel: string;
    subjectId: string;
    subjectName: string;
    teacherName: string | null;
    teacherAway: 'absent' | 'leave' | null;
    times: { start: string; end: string }[];
    due: boolean;
    chapters: { id: string; name: string }[];
    entry: {
      taught: string;
      homework: string;
      chapterId: string | null;
      writtenBy: { name: string };
      writtenAt: string;
      editedAt: string;
      files?: DiaryFile[];
    } | null;
  }[];
}

const diary = (
  title: string,
  view: 'mine' | 'class' | 'school',
  sub?: string,
): PageDef => ({
  title,
  sub,
  area: 'classroom',
  day: {},
  search: 'Search class or subject',
  async load({ date }) {
    const d = await read<DayDiary>('/classroom/day-diary', { view, date });
    const written = d.items.filter(i => i.entry).length;
    const due = d.items.filter(i => i.due && !i.entry).length;
    const rows: PRow[] = d.items.map(i => {
      const chapter = i.chapters.find(c => c.id === i.entry?.chapterId);
      const { entry } = i;
      const name = `${i.classLabel} · ${i.subjectName}`;
      return {
        id: `${i.classId}-${i.sectionId ?? ''}-${i.subjectId}`,
        title: name,
        lead: initialsOf(i.teacherName ?? i.subjectName),
        // The words themselves are read on their own screen: a list line stays one line.
        sub: dot(
          i.teacherName,
          i.times[0]
            ? clock12(i.times[0].start)
            : entry
            ? chatTime(entry.writtenAt)
            : '',
        ),
        tag: entry
          ? 'Written'
          : i.teacherAway
          ? 'Away'
          : i.due
          ? 'Not written'
          : undefined,
        tone: entry ? 'green' : i.teacherAway ? 'grey' : 'amber',
        diary: entry
          ? {
              title: name,
              sub: dot(
                i.teacherName,
                i.times[0]
                  ? timeRange(i.times[0].start, i.times[0].end)
                  : chatTime(entry.writtenAt),
              ),
              chapter: chapter?.name,
              taught: entry.taught,
              homework: entry.homework,
              files: entry.files ?? [],
            }
          : undefined,
      };
    });
    return {
      note: d.holiday ? `Holiday: ${d.holiday}` : undefined,
      stats: [
        { value: written, label: 'Written', tone: 'green' },
        { value: due, label: 'Not written', tone: 'amber' },
        { value: d.items.length, label: 'Lessons', tone: 'blue' },
      ],
      sections: [{ rows, empty: 'No class work for this day.' }],
    };
  },
});

export const dailyReport = diary('Teacher Daily Report', 'school');
