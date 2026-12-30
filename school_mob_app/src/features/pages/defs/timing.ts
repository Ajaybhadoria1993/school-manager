/** School timings, class timetables and the daily class work (Academics menu). */
import { chatTime, clock12, initialsOf } from '@/core/utils/dates';
import {
  chapterNames,
  targetText,
  syllabusText,
  WHEN_LABEL,
  type TargetsList,
} from '@/features/targets/model';
import { doneOf } from '@/features/syllabus/model';
import { syllabusApi } from '@/features/syllabus/api';
import { day, dot, plural, timeRange } from '../format';
import {
  timingCards,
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
 * The whole school's timing on top with the classes that follow it, and under it only the departments and classes whose timing is different
 * (2026-12-29, the owner). Each card says how many periods and how many minutes each, and opens to the day's rows.
 */
export const timings: PageDef = {
  title: 'School timings',
  area: 'timetable',
  async load() {
    const [list, structure] = await Promise.all([
      read<{ items: TimingSchedule[] }>('/timetable/schedules'),
      read<Structure>('/academics/structure'),
    ]);
    const { school, own } = timingCards(
      list.items,
      structure.departments,
      structure.classes,
    );
    return {
      sections: [
        {
          rows: [{ id: 'school', title: school.title, timing: school }],
        },
        ...(own.length
          ? [
              {
                title: 'Different timing',
                rows: own.map(card => ({
                  id: card.id,
                  title: card.title,
                  timing: card,
                })),
              },
            ]
          : []),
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

/** A half of what was written is given: its words, a photo, or (class work) the chapter taught. The same rule as the website. */
const halfGiven = (
  entry: DayDiary['items'][number]['entry'],
  part: 'taught' | 'homework',
): boolean =>
  !!entry &&
  (!!entry[part].trim() ||
    !!entry.files?.some(f => f.part === part) ||
    (part === 'taught' && !!entry.chapterId));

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
    const given = (part: 'taught' | 'homework') =>
      `${lessons.filter(i => halfGiven(i.entry, part)).length} of ${
        lessons.length
      }`;
    // Only a subject whose periods are over counts as not given; the rest is "Not yet".
    const due = lessons.filter(
      i => i.due && i.over && !i.entry && !i.teacherAway,
    ).length;
    // A lesson of an absent teacher is Away, counted apart.
    const away = lessons.filter(i => i.teacherAway && !i.entry).length;
    const rows: PRow[] = lessons.map(i => {
      const chapter = i.chapters.find(c => c.id === i.entry?.chapterId);
      const { entry } = i;
      const name = `${i.classLabel} · ${i.subjectName}`;
      const cw = halfGiven(entry, 'taught');
      const hw = halfGiven(entry, 'homework');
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
        // Which of the two was given is seen in the list itself (2026-12-30).
        tag: cw
          ? hw
            ? 'CW + HW'
            : 'Only CW'
          : hw
          ? 'Only HW'
          : i.teacherAway
          ? 'Away'
          : i.due
          ? i.over
            ? 'Not given'
            : 'Not yet'
          : undefined,
        tone:
          cw && hw
            ? 'green'
            : !cw && !hw && (i.teacherAway || !i.over)
            ? 'grey'
            : 'amber',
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
        { value: given('taught'), label: 'Class work', tone: 'green' },
        { value: given('homework'), label: 'Homework', tone: 'green' },
        { value: due, label: 'Not given', tone: 'amber' },
        { value: away, label: 'Away', tone: 'grey' },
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
    return [['Periods', 'No periods in the timetable yet']];
  }
  return [
    ['Periods this week', String(w.week)],
    ...[...w.lessons]
      .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
      .map(
        l =>
          [
            `${WEEKDAYS[l.day].slice(0, 3)} · ${clock12(l.start)}`,
            dot(l.label, l.subjectName, `until ${clock12(l.end)}`, l.room),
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
 * Syllabus (docs/teaching-progress.md > Syllabus): every class's subjects, each
 * with its teacher and how many chapters are done; opened, every chapter. The
 * teachers write it in Syllabus & Target. One read; the class is chosen here.
 */
export const syllabus: PageDef = {
  title: 'Syllabus',
  area: 'classroom',
  search: 'Search class, subject or teacher',
  async load() {
    const all = await syllabusApi.list();
    const unit = (r: (typeof all)[number]) =>
      `${r.classId}-${r.sectionId ?? ''}`;
    const classes = [...new Map(all.map(r => [unit(r), r.classLabel]))];
    const written = all.filter(r => r.chapters.length > 0).length;
    return {
      stats: [
        { value: written, label: 'Written', tone: 'green' },
        { value: all.length - written, label: 'Not written', tone: 'grey' },
      ],
      filters:
        classes.length > 1
          ? [
              {
                key: 'class',
                all: 'All classes',
                choices: classes.map(([id, name]) => ({ id, name })),
              },
            ]
          : [],
      sections: [
        {
          rows: all.map(r => {
            const total = r.chapters.length;
            const done = doneOf(r.chapters);
            return {
              id: `${unit(r)}-${r.subjectId}`,
              title: `${r.classLabel} · ${r.subjectName}`,
              sub: r.teacherName ?? 'No teacher',
              lead: initialsOf(r.subjectName),
              tag: total === 0 ? 'Not written' : `${done} of ${total} done`,
              tone: total === 0 ? 'grey' : done === total ? 'green' : 'blue',
              only: { class: unit(r) },
              details: r.chapters.map(
                c =>
                  [
                    `${c.number}. ${c.name}`,
                    c.done
                      ? dot('Done', c.completedOn && day(c.completedOn))
                      : c.late
                      ? 'Not done, late'
                      : 'Not done',
                  ] as [string, string],
              ),
            };
          }),
          empty: 'No subject is given to a class yet.',
        },
      ],
    };
  },
};

/**
 * Teacher targets (docs/teaching-progress.md > Targets): each subject with its
 * teacher, the chapters done and the targets the teacher wrote ("Chapter 1 to 4 by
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
      sub: dot(r.teacherName ?? 'No teacher', syllabusText(r)),
      lead: initialsOf(r.subjectName),
      tag: r.lines.length === 0 ? 'Not set' : plural(r.lines.length, 'target'),
      tone: r.lines.length === 0 ? 'grey' : 'green',
      details: r.lines.map(
        l =>
          [
            targetText(l),
            dot(WHEN_LABEL[l.when], chapterNames(l).join(', ')),
          ] as [string, string],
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
