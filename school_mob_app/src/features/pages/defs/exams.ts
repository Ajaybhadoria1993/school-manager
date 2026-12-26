/** Exams, marks and results (Teaching and Academics menus). */
import { clock12, todayInIndia, weekdayDay } from '@/core/utils/dates';
import type { Tone } from '@/core/theme/theme';
import { dayRange, dot, fullDay, plural, sentence } from '../format';
import {
  paperSections,
  type MyExamPaper,
} from '@/features/exams/chaptersModel';
import { examsApi } from '@/features/exams/api';
import type { ReportState } from '@/features/exams/model';
import { read } from '../http';
import type {
  PageDef,
  PChoice,
  PFilter,
  PRow,
  PSection,
  PView,
} from '../types';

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
        myPapers?: MyExamPaper[];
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

/**
 * My exams: Time table (the whole exam, the teacher's duty) and My papers (2026-12-09: each paper of a class where they teach the subject, its
 * date, time and room, and the chapters they send to the admin, grouped by where they stand).
 */
export const myExams: PageDef = {
  title: 'My exams',
  area: 'exams',
  tabs: [
    { key: 'timetable', label: 'Time table' },
    { key: 'papers', label: 'My papers' },
  ],
  choices: teacherChoices,
  choiceName: 'Exam',
  async load({ choice, tab }) {
    if (tab === 'papers') {
      const t = await read<TeacherExams>('/exams/teacher', { examId: choice });
      const sections = paperSections(t.exam?.myPapers ?? []);
      return {
        sections: sections.length
          ? sections
          : [
              {
                rows: [],
                empty: t.exam
                  ? 'You teach none of this exam’s papers.'
                  : 'No exam yet.',
              },
            ],
      };
    }
    const [t, duties] = await Promise.all([
      read<TeacherExams>('/exams/teacher', { examId: choice }),
      read<{ items: Duty[] }>('/exams/my-duties'),
    ]);
    const e = t.exam;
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

interface ClassResult {
  classId?: string;
  sectionId?: string | null;
  label: string;
  /** Where the class's report cards stand (2026-12-17); an older server leaves it out. */
  report?: ReportState;
  papers: {
    id: string;
    subject: { name: string };
    date: string;
    held: boolean;
  }[];
  students: {
    id: string;
    name: string;
    rollNumber: number | null;
    results: ({
      marks: number | null;
      absent: boolean;
      outOf: number | null;
      grade?: string;
    } | null)[];
    total: number | null;
    outOf: number;
    percent: number | null;
  }[];
}

/**
 * The report cards of a class on the class teacher's My class (2026-12-17, the owner: "Preview ka button aaye, class teacher publish kare tabhi parent ko
 * dikhe"): a row that says what still waits, then opens every child's card once all marks are in, with Publish (or Take back) under it. The school's
 * School results page has the same row for every class (2026-12-17, the owner: "admin ke liye bhi publish button").
 */
function reportRow(
  examId: string,
  c: Pick<ClassResult, 'classId' | 'sectionId' | 'label'>,
  report: ReportState,
  /** The row's name: "Report cards" under a class teacher's own class, the class's name on the school's list. */
  title = 'Report cards',
): PRow {
  const unit = { classId: c.classId ?? '', sectionId: c.sectionId ?? null };
  const open = report.ready || !!report.published;
  const published = !!report.published;
  const waiting = `Marks still to come: ${report.waiting
    .map(w => `${w.subject} (${w.left} left)`)
    .join(', ')}`;
  // Published and then not complete again (a child joined, a paper was added): the parents still see it, and the teacher is told what is missing.
  const incomplete = published && !report.ready;
  return {
    id: `report-${unit.classId}-${unit.sectionId ?? ''}`,
    title,
    sub: report.published
      ? dot(
          `Published ${fullDay(todayInIndia(new Date(report.published.at)))}`,
          `by ${report.published.by}`,
          // Since 2026-12-22 a parent sees their child's card only once the school sends that child (website: Send to parent app).
          report.sent
            ? `Sent to the parent app: ${report.sent.count} of ${report.sent.of}`
            : report.sent === null
            ? 'Every parent of this class sees them'
            : '',
          incomplete ? waiting : '',
        )
      : report.ready
      ? 'All marks are in'
      : waiting,
    tag: published ? 'Published' : report.ready ? 'Ready' : 'Waiting',
    tone: incomplete ? 'amber' : published ? 'green' : report.ready ? 'blue' : 'amber',
    // The cards are looked at only once every mark is in (or the class is published already).
    ...(open ? { reportCards: { examId, ...unit, label: c.label } } : {}),
    // Only the school sends results to the parent app (2026-12-22): the button shows for the school admin and the principal (the screen draws it by role).
    ...(open && unit.classId ? { sendToParents: { examId, ...unit, label: c.label } } : {}),
    under:
      open && report.canPublish
        ? [
            {
              label: published ? 'Take back' : 'Publish',
              icon: published ? ('out' as const) : ('send' as const),
              needs: [],
              own: true,
              ask: () => ({
                title: published
                  ? `Take back the report cards of ${c.label}?`
                  : `Publish the report cards of ${c.label}?`,
                note: published
                  ? 'The parents will not see their child\'s marks or report card until you publish again. Nothing is deleted.'
                  : 'The class is published, but a parent sees their child\'s marks and report card only after the school sends that child to the parent app (fees can be checked there). You can take it back later.',
                send: () => examsApi.setPublished(examId, unit, !published),
                done: published
                  ? 'Report cards taken back.'
                  : 'Report cards published. The parents see a child\'s only after the school sends it to the parent app.',
                save: published ? 'Take back' : 'Publish',
              }),
            },
          ]
        : [],
  };
}

/** Where a class teacher (and the school) sees the class's marks on the school's marksheet template (2026-12-20). */
export function marksheetSection(
  classes: { classId?: string; sectionId?: string | null; label: string }[],
): PSection[] {
  const rows: PRow[] = classes.flatMap(c =>
    c.classId
      ? [
          {
            id: `marksheet-${c.classId}-${c.sectionId ?? ''}`,
            title: c.label,
            sub: 'Preview with the marks entered so far',
            marksheet: { classId: c.classId, sectionId: c.sectionId ?? null, label: c.label },
          },
        ]
      : [],
  );
  return rows.length > 0 ? [{ title: 'Marksheet', rows }] : [];
}

/** A class teacher's class as a marksheet (2026-12-09): a row per child, a line per subject, blank until its teacher enters the marks. */
export function classSheetSections(classes: ClassResult[], examId?: string): PSection[] {
  return classes.map(c => ({
    title: `My class · ${c.label}`,
    empty: 'No children in this class yet.',
    rows: [
      ...(examId && c.report && c.students.length > 0 ? [reportRow(examId, c, c.report)] : []),
      ...c.students.map(st => ({
      id: `class-${c.label}-${st.id}`,
      title: st.name,
      sub: dot(
        st.rollNumber != null ? `Roll ${st.rollNumber}` : '',
        st.total != null ? `${st.total} / ${st.outOf}` : 'No marks yet',
      ),
      tag: st.percent != null ? `${st.percent}%` : undefined,
      tone: 'blue' as const,
      details: c.papers.map((p, i) => {
        const r = st.results[i];
        const value = r
          ? r.absent
            ? 'Absent'
            : r.grade
            ? r.grade
            : r.marks != null
            ? `${r.marks} / ${r.outOf ?? ''}`
            : '–'
          : p.held
          ? '–'
          : `on ${fullDay(p.date)}`;
        return [p.subject.name, value] as [string, string];
      }),
    })),
    ],
  }));
}

interface ClassTestRow {
  id: string;
  classId: string;
  sectionId: string | null;
  subjectName: string;
  date: string;
  topic: string;
  maxMarks: number;
  marked: number;
  average: number | null;
  label: string;
  by: string;
  children: number;
  /** Any marks at all, also a child's who has left the class since. */
  hasMarks?: boolean;
  /** A test still to be held whose day is no longer a school day: the holiday's name. */
  holiday?: string | null;
}

type TestState = 'due' | 'coming' | 'in';

const TEST_TONE: Record<TestState, Tone> = {
  due: 'red',
  coming: 'amber',
  in: 'green',
};
const TEST_GROUP: Record<TestState, string> = {
  due: 'Marks due',
  coming: 'Coming',
  in: 'Marks in',
};

/** One class or section, as the website's class filter knows it. */
const unitKey = (t: Pick<ClassTestRow, 'classId' | 'sectionId'>) =>
  `${t.classId}:${t.sectionId ?? 'none'}`;

/** The website's two filters of the list: the class (when there is more than one) and where the test stands. */
export function classTestFilters(items: ClassTestRow[]): PFilter[] {
  if (items.length === 0) {
    return [];
  }
  const classes = [...new Map(items.map(t => [unitKey(t), t.label]))].map(
    ([id, name]) => ({ id, name }),
  );
  return [
    ...(classes.length > 1
      ? [{ key: 'class', all: 'All classes', choices: classes }]
      : []),
    {
      key: 'status',
      all: 'All',
      choices: (['coming', 'due', 'in'] as TestState[]).map(id => ({
        id,
        name: TEST_GROUP[id],
      })),
    },
  ];
}

/** Where a class test stands: not held yet, held and no marks, or marks in (the website's testStatus). */
export function classTestState(
  t: Pick<ClassTestRow, 'date' | 'marked' | 'hasMarks'>,
  today: string,
): TestState {
  const written = t.hasMarks ?? t.marked > 0;
  return t.date > today ? 'coming' : written ? 'in' : 'due';
}

/**
 * The class tests (2026-12-09; their own page since 2026-12-11), grouped by where they stand (the ones that need marks first): the class, the day and who set it.
 * A row opens the test: its marks are entered or read there, and it can be taken away (features/classtests).
 */
export function classTestSections(
  items: ClassTestRow[],
  today: string,
): PSection[] {
  const groups = (['due', 'coming', 'in'] as TestState[]).map(state => ({
    state,
    rows: items
      .filter(t => classTestState(t, today) === state)
      .map(
        (t): PRow => ({
          id: t.id,
          title: `${t.subjectName}: ${t.topic}`,
          sub: dot(
            t.label,
            fullDay(t.date),
            `out of ${t.maxMarks}`,
            t.holiday ? `Holiday: ${t.holiday}` : '',
            state === 'coming' ? '' : `${t.marked} of ${t.children} marked`,
            t.by,
          ),
          tag: t.average != null ? `${t.average}% avg` : undefined,
          tone: TEST_TONE[state],
          classTest: { id: t.id, title: `${t.subjectName}: ${t.topic}` },
          only: { class: unitKey(t), status: state },
        }),
      ),
  }));
  const used = groups.filter(g => g.rows.length > 0);
  return used.length
    ? used.map(g => ({ title: TEST_GROUP[g.state], rows: g.rows }))
    : [{ rows: [], empty: 'No class test yet.' }];
}

const classTestsView = async (): Promise<PView> => {
  const r = await read<{ items: ClassTestRow[] }>('/classroom/tests/all');
  return {
    sections: classTestSections(r.items, todayInIndia()),
    filters: classTestFilters(r.items),
    none: 'No test here',
  };
};

interface TeacherResults {
  heldClasses?: number;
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

/** A teacher's class tests (2026-12-11; they were a tab of Result): set here, marked and read by opening one. */
export const classTests: PageDef = {
  title: 'Class tests',
  area: 'classroom',
  action: () => ({
    label: 'Add a test',
    icon: 'plus',
    needs: [],
    teacherOwn: true,
    notHeads: true,
    route: 'AddClassTest',
  }),
  load: classTestsView,
};

/** The school only reads the class tests and their marks. */
export const schoolClassTests: PageDef = {
  title: 'Class tests',
  area: 'classroom',
  load: classTestsView,
};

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
    // A class teacher also reads the whole class's marksheet (one more read, only for them).
    const mine = r.heldClasses
      ? await read<{ classes: ClassResult[] }>('/exams/teacher/class-results', {
          examId: choice,
        })
      : null;
    return {
      sections: [
        {
          title: mine ? 'My subjects' : undefined,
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
        // A server that says where the report cards stand has the marksheets too.
        ...marksheetSection((mine?.classes ?? []).filter(c => c.report && c.students.length > 0)),
        ...classSheetSections(mine?.classes ?? [], choice),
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
  /** Where the class's report cards stand; an older server leaves it out. */
  report?: ReportState;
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
        // Where each class's report cards stand, and Publish / Take back (the school publishes any class).
        ...(r.classes.some(c => c.report && c.students > 0)
          ? [
              {
                title: 'Report cards',
                rows: r.classes.flatMap(c =>
                  c.report && c.students > 0
                    ? [reportRow(choice, c, c.report, c.label)]
                    : [],
                ),
              },
            ]
          : []),
        ...marksheetSection(r.classes.filter(c => c.report && c.students > 0)),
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
