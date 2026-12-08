/** Exams, marks and results (Teaching and Academics menus). */
import { clock12, weekdayDay } from '@/core/utils/dates';
import type { Tone } from '@/core/theme/theme';
import { dayRange, dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import type { PageDef, PChoice, PRow } from '../types';

interface Exam {
  id: string;
  name: string;
  typeLabel: string;
  startDate: string;
  endDate: string;
  status: 'upcoming' | 'running' | 'over';
  paperCount: number;
  classCount: number;
  note: string | null;
  audience?: { label: string };
  reportBefore?: number | null;
  active?: boolean;
}

const EXAM_TONE: Record<Exam['status'], Tone> = {
  upcoming: 'amber',
  running: 'green',
  over: 'grey',
};

const examRow = (e: Exam): PRow => ({
  id: e.id,
  title: e.name,
  sub: dot(e.typeLabel, dayRange(e.startDate, e.endDate)),
  exam: {
    id: e.id,
    title: e.name,
    sub: dot(e.typeLabel, dayRange(e.startDate, e.endDate)),
  },
  tag: sentence(e.status),
  tone: EXAM_TONE[e.status],
  details: [
    [
      'Classes',
      e.audience?.label ?? (e.classCount ? String(e.classCount) : ''),
    ],
    ['Papers', e.paperCount ? String(e.paperCount) : ''],
    ['Come before', e.reportBefore ? `${e.reportBefore} minutes` : ''],
    ['Note', e.note ?? ''],
  ].filter(([, v]) => v) as [string, string][],
});

export const exam: PageDef = {
  title: 'Exam',
  area: 'exams',
  tabs: [
    { key: 'active', label: 'Exams' },
    { key: 'inactive', label: 'Inactive' },
  ],
  search: 'Search exams',
  async load({ tab }) {
    const r = await read<{ items: Exam[]; inactive?: number }>(
      '/exams',
      tab === 'inactive' ? { status: 'inactive' } : {},
    );
    const running = r.items.filter(e => e.status === 'running').length;
    const upcoming = r.items.filter(e => e.status === 'upcoming').length;
    return {
      stats:
        tab === 'active'
          ? [
              { value: running, label: 'Running', tone: 'green' },
              { value: upcoming, label: 'Upcoming', tone: 'amber' },
              { value: r.items.length, label: 'All', tone: 'blue' },
            ]
          : undefined,
      sections: [
        {
          empty: tab === 'active' ? 'No exam yet.' : 'No inactive exam.',
          rows: r.items.map(examRow),
        },
      ],
    };
  },
};

const examChoices = async (): Promise<PChoice[]> => {
  const r = await read<{ items: Exam[] }>('/exams');
  return [...r.items]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map(e => ({ id: e.id, name: e.name }));
};

const teacherChoices = async (): Promise<PChoice[]> => {
  const r = await read<{ items: Exam[] }>('/exams/teacher');
  return [...r.items]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map(e => ({ id: e.id, name: e.name }));
};

interface TeacherPaper {
  id: string;
  subject: { name: string };
  date: string;
  startTime: string;
  endTime: string;
  maxMarks: number | null;
  classes: { name?: string; label?: string }[];
  myClassIds: string[];
  holiday: string | null;
}

interface TeacherExams {
  exam:
    | (Exam & {
        papers: TeacherPaper[];
        rooms: {
          room: string;
          mine?: boolean;
          teachers?: { name: string }[];
        }[];
      })
    | null;
}

interface Duty {
  exam: { id: string; name: string };
  room: string;
  with: string[];
  students: number;
  days: {
    date: string;
    startTime: string;
    endTime: string;
    papers: { subject: string; classes: string[] }[];
  }[];
}

export const myExams: PageDef = {
  title: 'My exams',
  area: 'exams',
  choices: teacherChoices,
  choiceName: 'Exam',
  async load({ choice }) {
    const [t, duties] = await Promise.all([
      read<TeacherExams>('/exams/teacher', { examId: choice }),
      read<{ items: Duty[] }>('/exams/my-duties'),
    ]);
    const e = t.exam;
    const mine = (e?.papers ?? []).filter(p => p.myClassIds.length > 0);
    return {
      note: e
        ? dot(e.name, dayRange(e.startDate, e.endDate), sentence(e.status))
        : undefined,
      sections: [
        {
          title: 'Exam time table',
          empty: 'The time table is not made yet.',
          rows: (e?.papers ?? []).length
            ? [
                {
                  id: `sheet-${e?.id}`,
                  title: e?.name ?? 'Exam',
                  sub: dot(
                    plural(e?.papers.length ?? 0, 'paper'),
                    dayRange(e?.startDate, e?.endDate),
                  ),
                  exam: {
                    id: e?.id ?? '',
                    title: e?.name ?? 'Exam',
                    sub: dayRange(e?.startDate, e?.endDate),
                    teacher: true,
                  },
                },
              ]
            : [],
        },
        {
          title: 'My papers',
          empty: e ? 'You teach none of this exam’s papers.' : 'No exam yet.',
          rows: mine.map(p => ({
            id: p.id,
            title: p.subject.name,
            sub: dot(
              fullDay(p.date),
              `${clock12(p.startTime)} – ${clock12(p.endTime)}`,
              p.maxMarks ? `out of ${p.maxMarks}` : '',
            ),
            tag: p.holiday ? 'Holiday' : undefined,
            tone: 'amber',
            details: [
              [
                'Classes',
                p.classes
                  .map(c => c.name ?? c.label ?? '')
                  .filter(Boolean)
                  .join(', '),
              ],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
        {
          title: 'My exam duty',
          empty: 'You have no duty.',
          rows: duties.items.map(d => ({
            id: `${d.exam.id}-${d.room}`,
            title: `${d.exam.name} · Room ${d.room}`,
            sub: dot(
              plural(d.students, 'student'),
              d.with.length ? `with ${d.with.join(', ')}` : '',
            ),
            details: d.days.map(
              day =>
                [
                  `${fullDay(day.date)} ${clock12(day.startTime)}`,
                  day.papers
                    .map(p => `${p.subject} (${p.classes.join(', ')})`)
                    .join('; '),
                ] as [string, string],
            ),
          })),
        },
      ],
    };
  },
};

interface TeacherResults {
  sheets: {
    paperId: string;
    classId: string;
    sectionId: string | null;
    label: string;
    subject: { name: string };
    date: string;
    held: boolean;
    maxMarks: number | null;
    children: number;
    marked: number;
  }[];
}

export const myResults: PageDef = {
  title: 'Result',
  area: 'exams',
  choices: teacherChoices,
  choiceName: 'Exam',
  async load({ choice }) {
    if (!choice) {
      return { sections: [{ rows: [], empty: 'No exam yet.' }] };
    }
    const r = await read<TeacherResults>('/exams/teacher/results', {
      examId: choice,
    });
    return {
      sections: [
        {
          empty: 'No marksheet to fill in this exam.',
          rows: r.sheets.map(s => ({
            id: `${s.paperId}-${s.classId}-${s.sectionId ?? ''}`,
            title: `${s.label} · ${s.subject.name}`,
            sub: dot(
              fullDay(s.date),
              s.maxMarks ? `out of ${s.maxMarks}` : '',
              `${s.marked} of ${s.children} marked`,
            ),
            marks: {
              sheet: {
                paperId: s.paperId,
                classId: s.classId,
                sectionId: s.sectionId,
              },
              title: s.subject.name,
            },
            tag: !s.held
              ? 'Not held'
              : s.marked >= s.children && s.children > 0
              ? 'Done'
              : 'Marks due',
            tone: !s.held
              ? 'grey'
              : s.marked >= s.children && s.children > 0
              ? 'green'
              : 'amber',
          })),
        },
      ],
    };
  },
};

interface ClassSummary {
  classId: string;
  sectionId: string | null;
  label: string;
  students: number;
  subjects: number;
  done: number;
  average: number | null;
  highest: number | null;
}

export const schoolResults: PageDef = {
  title: 'School results',
  area: 'exams',
  choices: examChoices,
  choiceName: 'Exam',
  search: 'Search classes',
  async load({ choice }) {
    if (!choice) {
      return { sections: [{ rows: [], empty: 'No exam yet.' }] };
    }
    const r = await read<{ classes: ClassSummary[] }>(
      `/exams/${choice}/results`,
    );
    return {
      sections: [
        {
          empty: 'No marks entered in this exam yet.',
          rows: r.classes.map(c => ({
            id: `${c.classId}-${c.sectionId ?? ''}`,
            title: c.label,
            sub: dot(
              plural(c.students, 'student'),
              `${c.done} of ${c.subjects} subjects done`,
            ),
            tag:
              c.average != null ? `${Math.round(c.average)}% avg` : undefined,
            tone: 'blue',
            details:
              c.highest != null
                ? ([['Highest', `${Math.round(c.highest)}%`]] as [
                    string,
                    string,
                  ][])
                : [],
          })),
        },
      ],
    };
  },
};

interface ExamStructure {
  classes: {
    id: string;
    name: string;
    sections: { id: string; name: string }[];
  }[];
}

interface ClassExamList {
  items: {
    id: string;
    name: string;
    typeLabel: string;
    startDate: string;
    endDate: string;
    papers: {
      id: string;
      subject: { name: string };
      date: string;
      startTime: string;
      endTime: string;
      topic: string | null;
      maxMarks: number | null;
      holiday: string | null;
    }[];
  }[];
}

/** "Class 5A", "Nursery - A"; a class with one section is just its name (the website's `sectionedName`). */
export function unitName(
  className: string,
  sectionName: string | null,
  sections: number,
): string {
  if (!sectionName || sections <= 1) {
    return className;
  }
  return /\d$/.test(className) && /^[A-Za-z]{1,2}$/.test(sectionName)
    ? `${className}${sectionName}`
    : `${className} - ${sectionName}`;
}

/** One class's exams, paper by paper with the day and the time (read only: the reception's, no marks). */
export async function classExamLines(
  classId: string,
  sectionId: string | null,
): Promise<[string, string][]> {
  const r = await read<ClassExamList>('/exams/class', {
    classId,
    sectionId: sectionId ?? 'none',
  });
  if (r.items.length === 0) {
    return [['Exams', 'No exam or test yet']];
  }
  return r.items.flatMap(e => [
    [e.name, dot(e.typeLabel, dayRange(e.startDate, e.endDate))] as [
      string,
      string,
    ],
    ...(e.papers.length === 0
      ? ([['', 'Timetable not made yet']] as [string, string][])
      : e.papers.map(
          p =>
            [
              `${weekdayDay(p.date)} · ${clock12(p.startTime)}`,
              dot(
                p.subject.name,
                p.topic,
                `until ${clock12(p.endTime)}`,
                p.maxMarks != null ? `out of ${p.maxMarks}` : '',
                p.holiday ? `holiday: ${p.holiday}` : '',
              ),
            ] as [string, string],
        )),
  ]);
}

/** Pick a class: its exams day by day, with the time (the reception's Exam timetable). */
export const examTimetable: PageDef = {
  title: 'Exam timetable',
  area: 'exams',
  search: 'Search a class',
  async load() {
    const s = await read<ExamStructure>('/academics/structure');
    const rows: PRow[] = s.classes.flatMap(c =>
      (c.sections.length ? c.sections : [null]).map(sec => ({
        id: `${c.id}-${sec?.id ?? ''}`,
        title: unitName(c.name, sec?.name ?? null, c.sections.length),
        lazy: {
          key: `exam-timetable-${c.id}-${sec?.id ?? 'none'}`,
          load: () => classExamLines(c.id, sec?.id ?? null),
        },
      })),
    );
    return { sections: [{ empty: 'No class yet.', rows }] };
  },
};
