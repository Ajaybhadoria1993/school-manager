/** School timings, class timetables and the daily class work (Academics menu). */
import { chatTime, clock12, initialsOf } from '@/core/utils/dates';
import {
  targetText,
  topicsText,
  WHEN_LABEL,
  type TargetsList,
} from '@/features/targets/model';
import { dot, plural, timeRange } from '../format';
import {
  classesTitle,
  groupClasses,
  groupDetails,
  groupSummary,
  type TimingClass,
  type TimingSchedule,
} from '@/features/timetable/timingModel';
import { read } from '../http';
import type { DiaryFile } from '@/features/classwork/model';
import type { PageDef, PRow } from '../types';

interface Structure {
  departments: { id: string; name: string }[];
  classes: {
    id: string;
    name: string;
    order: number;
    departmentId: string | null;
  }[];
}

/**
 * Which hours each class or department keeps, and what a day is made of (Assembly, Period 1, Period 2 ...). Classes that follow the same timing
 * on every day are one row; the school's usual timing is the rows of the classes that have no timing of their own.
 */
export const timings: PageDef = {
  title: 'School timings',
  area: 'timetable',
  async load() {
    const [list, structure] = await Promise.all([
      read<{ items: TimingSchedule[] }>('/timetable/schedules'),
      read<Structure>('/academics/structure'),
    ]);
    const departments = [
      ...structure.departments,
      { id: '', name: 'Other classes' },
    ];
    const sections = departments.flatMap(dep => {
      const mine: TimingClass[] = structure.classes.filter(c =>
        dep.id
          ? c.departmentId === dep.id
          : !structure.departments.some(d => d.id === c.departmentId),
      );
      if (mine.length === 0) {
        return [];
      }
      return [
        {
          title: dot(dep.name, plural(mine.length, 'class', 'classes')),
          rows: groupClasses(list.items, mine).map(group => ({
            id: `${dep.id}:${group.classes.map(c => c.id).join(',')}`,
            title: classesTitle(group.classes, mine.length),
            sub: groupSummary(group),
            details: groupDetails(group),
          })),
        },
      ];
    });
    return {
      sections: sections.length
        ? sections
        : [{ empty: 'No timing is set yet.', rows: [] }],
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
    { key: 'published', label: 'Made' },
    { key: 'none', label: 'Not made' },
  ],
  search: 'Search classes',
  async load({ tab }) {
    const o = await read<Overview>('/timetable/overview', { status: tab });
    return {
      note: o.academicYear ? `Academic year ${o.academicYear.name}` : undefined,
      stats: [
        { value: o.summary.published, label: 'Made', tone: 'green' },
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
              u.errors ? plural(u.errors, 'clash', 'clashes') : '',
            ),
            // The week of periods opens on its own screen.
            timetable: {
              classId: u.classId,
              sectionId: u.sectionId,
              label: u.label,
            },
            tag: u.status === 'published' ? 'Made' : 'Not made',
            tone: u.status === 'published' ? 'green' : 'grey',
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
    over: boolean;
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
    // The lessons of the day: a subject with a period that day, or one with a note written (the website lists the same).
    const lessons = d.items.filter(i => i.due || i.entry);
    const written = lessons.filter(i => i.entry).length;
    // Only a subject whose periods are over counts as not written; the rest is "Not yet".
    const due = lessons.filter(
      i => i.due && i.over && !i.entry && !i.teacherAway,
    ).length;
    // A lesson of an absent teacher is Away, counted apart.
    const away = lessons.filter(i => i.teacherAway && !i.entry).length;
    const rows: PRow[] = lessons.map(i => {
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
          ? i.over
            ? 'Not written'
            : 'Not yet'
          : undefined,
        tone:
          entry ? 'green' : i.teacherAway || !i.over ? 'grey' : 'amber',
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
        { value: away, label: 'Away', tone: 'grey' },
        { value: lessons.length, label: 'Lessons', tone: 'blue' },
      ],
      sections: [{ rows, empty: 'No class work for this day.' }],
    };
  },
});

export const dailyReport = diary('Teacher Daily Report', 'school');

interface TeacherWeekLessons {
  lessons: {
    day: number;
    period: number;
    start: string;
    end: string;
    label: string;
    subjectName: string;
    room: string | null;
    published: boolean;
  }[];
  week: number;
}

const WEEKDAYS = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** Every lesson of one teacher, by day and time: the class, the subject and the hours. */
export async function teacherWeekLines(
  id: string,
): Promise<[string, string][]> {
  const w = await read<TeacherWeekLessons>(`/timetable/teachers/${id}`);
  if (w.lessons.length === 0) {
    return [['Lessons', 'No lesson in the time tables yet']];
  }
  return [
    ['Periods this week', String(w.week)],
    ...[...w.lessons]
      .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
      .map(
        l =>
          [
            `${WEEKDAYS[l.day].slice(0, 3)} · ${clock12(l.start)}`,
            dot(
              l.label,
              l.subjectName,
              `until ${clock12(l.end)}`,
              l.room,
            ),
          ] as [string, string],
      ),
  ];
}

/** Type a teacher's name: the classes they teach and at what time, day by day. */
export const teacherTimetables: PageDef = {
  title: 'Teacher timetable',
  area: 'timetable',
  search: 'Search a teacher',
  async load() {
    const list = await read<{
      items: {
        id: string;
        name: string;
        designation: string | null;
        classTeacherOf?: string[];
      }[];
    }>('/staff/teachers', { status: 'active' });
    return {
      sections: [
        {
          empty: 'No teacher yet.',
          rows: list.items.map(t => ({
            id: t.id,
            title: t.name,
            lead: initialsOf(t.name),
            sub: dot(
              t.designation,
              t.classTeacherOf?.length
                ? `Class teacher ${t.classTeacherOf.join(', ')}`
                : '',
            ),
            lazy: {
              key: `teacher-week-${t.id}`,
              load: () => teacherWeekLines(t.id),
            },
          })),
        },
      ],
    };
  },
};

/**
 * Teacher targets (docs/teaching-progress.md > Targets): each subject with its
 * teacher, the topics done and the targets the teacher wrote ("4 chapters by
 * 30 Sep · Month end"). One read.
 */
export const teacherTargets: PageDef = {
  title: 'Teacher targets',
  area: 'classroom',
  search: 'Search class, subject or teacher',
  async load() {
    const o = await read<TargetsList>('/classroom/targets');
    const rows: PRow[] = o.rows.map(r => ({
      id: `${r.classId}-${r.sectionId ?? ''}-${r.subjectId}`,
      title: `${r.classLabel} · ${r.subjectName}`,
      sub: dot(r.teacherName ?? 'No teacher', topicsText(r)),
      lead: initialsOf(r.subjectName),
      tag: r.lines.length === 0 ? 'Not set' : plural(r.lines.length, 'target'),
      tone: r.lines.length === 0 ? 'grey' : 'green',
      details: r.lines.map(
        l => [targetText(l), WHEN_LABEL[l.when]] as [string, string],
      ),
    }));
    const set = o.rows.filter(r => r.lines.length > 0).length;
    return {
      stats: [
        { value: set, label: 'Set', tone: 'green' },
        { value: o.rows.length - set, label: 'Not set', tone: 'grey' },
      ],
      sections: [{ rows, empty: 'No subject is given to a class yet.' }],
    };
  },
};
