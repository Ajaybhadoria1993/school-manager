/** Exams, marks and results (Teaching and Academics menus). */
import { clock12, todayInIndia, weekdayDay } from '@/core/utils/dates';
import type { Tone } from '@/core/theme/theme';
import { dayRange, dot, fullDay, nearDay, plural, sentence } from '../format';
import {
  paperSections,
  type MyExamPaper,
} from '@/features/exams/chaptersModel';
import {
  childSubjects,
  subjectChildren,
  teachersOf,
} from '@/features/exams/subjectResult';
import { examsApi } from '@/features/exams/api';
import { noPaperLine, type ReportState } from '@/features/exams/model';
import { useSession } from '@/core/session/sessionStore';
import { canOnSchool } from '@/core/utils/permissions';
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

/** An exam that is over says so on its chip (2026-12-31, the owner). */
const asChoice = (e: Exam): PChoice => ({
  id: e.id,
  name: e.name,
  done: e.status === 'over',
});

/**
 * The exams to choose from, in the server's order as on the web (2026-12-31, the owner): the one that is on, the next ones as they come
 * (Half-Yearly before Annual), then the ones that are over.
 */
const examChoices = async (): Promise<PChoice[]> => {
  const r = await read<{ items: Exam[] }>('/exams');
  return r.items.map(asChoice);
};

const teacherChoices = async (): Promise<PChoice[]> => {
  const r = await read<{ items: Exam[] }>('/exams/teacher');
  return r.items.map(asChoice);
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
      const papers = t.exam?.myPapers ?? [];
      const sections = paperSections(papers);
      return {
        filters: classChips(
          papers.map(p => ({ id: p.classId, label: p.className })),
        ),
        none: 'No paper here.',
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
      noteDone: e?.status === 'over',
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
                  tag: e?.status === 'over' ? 'Over' : undefined,
                  tone: 'green',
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

export interface ClassResult {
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
    /** How many of the children on the paper have a result. */
    marked: number;
    takers: number;
    /** The subject's teachers in this class, and who entered the marks that are in (2026-12-31); an older server leaves them out. */
    teachers?: string[];
    enteredBy?: string[];
  }[];
  students: {
    id: string;
    name: string;
    rollNumber: number | null;
    /** The papers (by id) of subjects this child does not take. */
    notTaking?: string[];
    results: ({
      marks: number | null;
      absent: boolean;
      outOf: number | null;
      grade?: string;
      /** Away for these lines only ("Oral"). An older server leaves it out. */
      absentIn?: string[];
      /** Lines given as a grade beside others in marks ("Oral A"). */
      gradesIn?: string[];
    } | null)[];
    total: number | null;
    outOf: number;
    percent: number | null;
  }[];
}


/**
 * The report cards of a class on the class teacher's Class result (2026-12-17, the owner: "Preview ka button aaye, class teacher publish kare tabhi parent ko
 * dikhe"): a row that says what still waits, then opens every child's card once all marks are in, with Publish (or Take back) under it. The school's
 * School results page has the same row for every class (2026-12-17, the owner: "admin ke liye bhi publish button").
 */
function reportRow(
  examId: string,
  c: Pick<ClassResult, 'classId' | 'sectionId' | 'label'>,
  report: ReportState,
  /** The class's name. */
  title: string,
): PRow {
  const unit = { classId: c.classId ?? '', sectionId: c.sectionId ?? null };
  const open = report.ready || !!report.published;
  const published = !!report.published;
  // Whoever sends results has Send to parent app on the row, which publishes the class too (2027-01-01, the owner): no Publish beside it.
  const { user } = useSession.getState();
  const sends = !!user && canOnSchool(user, 'exams.release');
  const mayAct = published
    ? report.canTakeBack ?? report.canPublish
    : report.canPublish && !sends;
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
    // Only the school, and whoever it gave the permission, sends results to the parent app: the screen draws the button by exams.release.
    ...(open && unit.classId ? { sendToParents: { examId, ...unit, label: c.label } } : {}),
    under:
      open && mayAct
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
                // A subject whose paper was never made is not waited for: said here, before it is too late.
                warn:
                  !published && report.noPaper
                    ? noPaperLine(report.noPaper)
                    : undefined,
                note: published
                  ? 'The parents will not see their child\'s marks or report card until you publish again. Nothing is deleted.'
                  : 'The results go to the school. The school checks them and then sends them to the parent app. Teachers cannot change the marks after this without the school admin\'s permission, and the remarks are locked. You can take it back until the school sends it.',
                send: () => examsApi.setPublished(examId, unit, !published),
                done: published
                  ? 'Report cards taken back.'
                  : 'Report cards published. The school will check them and send them to the parent app.',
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

/** The report cards of the classes a class teacher holds: a row per class (what still waits, the cards, Publish). */
export function reportSection(
  classes: ClassResult[],
  examId: string,
): PSection[] {
  const rows = classes.flatMap(c =>
    c.report
      ? [
          {
            ...reportRow(examId, c, c.report, c.label),
            only: { class: classKey(c) },
          },
        ]
      : [],
  );
  return rows.length > 0 ? [{ title: 'Report cards', rows }] : [];
}

/** The classes below 1, in the order a school has them; any other name without a number comes after these. */
const PRE_PRIMARY = ['play', 'pre', 'nursery', 'lkg', 'ukg', 'kg'];

/** Where a class comes in a list of classes: Nursery, LKG, UKG, then 1, 2 ... 12. */
const classRank = (label: string): number => {
  const number = label.match(/\d+/);
  if (number) {
    return PRE_PRIMARY.length + 1 + Number(number[0]);
  }
  const at = PRE_PRIMARY.findIndex(w => label.toLowerCase().startsWith(w));
  return at < 0 ? PRE_PRIMARY.length : at;
};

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
          of: t.label,
          day: nearDay(t.date),
          sub: dot(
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
  sheets: {
    paperId: string;
    classId: string;
    sectionId: string | null;
    label: string;
    subject: { name: string };
    date: string;
    held: boolean;
    maxMarks: number | null;
    gradeOnly?: boolean;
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

type TeacherSheet = TeacherResults['sheets'][number];

/** One class at a time (2026-12-31, the owner: "Nursery me Nursery, UKG me UKG, mix mat karo"): a chip for each class, the first on; none for one class. */
function classChips(classes: { id: string; label: string }[]): PFilter[] {
  const names = new Map(
    [...classes]
      .sort(
        (a, b) =>
          classRank(a.label) - classRank(b.label) ||
          a.label.localeCompare(b.label),
      )
      .map(c => [c.id, c.label]),
  );
  return names.size > 1
    ? [
        {
          key: 'class',
          choices: [...names].map(([id, name]) => ({ id, name })),
        },
      ]
    : [];
}

/** Class by class (3, 4, 5, 7), and in one class the papers by their day. */
export const byClass = (a: TeacherSheet, b: TeacherSheet): number =>
  classRank(a.label) - classRank(b.label) ||
  a.label.localeCompare(b.label) ||
  a.date.localeCompare(b.date);

/**
 * Result (2026-12-31, the owner: "mujhe upar meri class aaye, us par click karke number daal dun"): only the classes they teach, one at a time, each
 * subject opening its students to write the marks. A class teacher's own class is on Class result.
 */
export const myResults: PageDef = {
  title: 'Add marks',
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
    const filters = classChips(
      r.sheets.map(s => ({ id: unitKey(s), label: s.label })),
    );
    return {
      filters,
      none: 'No subject here.',
      sections: [
        {
          // The chip that is on says the class already.
          title: filters.length > 0 ? undefined : r.sheets[0]?.label,
          empty: 'You teach none of this exam’s papers.',
          rows: [...r.sheets].sort(byClass).map(s => ({
            id: `${s.paperId}-${s.classId}-${s.sectionId ?? ''}`,
            title: s.subject.name,
            only: { class: unitKey(s) },
            day: nearDay(s.date),
            sub: dot(
              s.gradeOnly ? 'Grade' : s.maxMarks ? `out of ${s.maxMarks}` : '',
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
              ? 'Upcoming'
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

const classKey = (c: ClassResult) => `${c.classId}:${c.sectionId ?? ''}`;

/** A subject of the class: its teacher and how many children have their marks; it opens the list of them (read only). */
function subjectRow(
  examId: string,
  c: ClassResult,
  p: ClassResult['papers'][number],
): PRow {
  const left = subjectChildren(c, p.id).filter(x => x.state === 'left').length;
  const done = left === 0 && c.students.length > 0;
  const begun = p.held || p.marked > 0;
  return {
    id: `subject-${classKey(c)}-${p.id}`,
    title: p.subject.name,
    day: nearDay(p.date),
    sub: dot(
      teachersOf(p),
      begun ? `${p.marked} of ${p.takers} marked` : '',
    ),
    tag: done ? 'Done' : begun ? `${left} left` : 'Upcoming',
    tone: done ? 'green' : begun ? 'amber' : 'grey',
    subjectResult: {
      examId,
      classId: c.classId ?? '',
      sectionId: c.sectionId ?? null,
      paperId: p.id,
      title: p.subject.name,
      label: c.label,
    },
    only: { class: classKey(c) },
  };
}

/** A child of the class: Marks done once every subject they take has its marks; it opens their marks subject by subject. */
function childRow(
  examId: string,
  c: ClassResult,
  st: ClassResult['students'][number],
): PRow {
  const mine = childSubjects(c, st.id);
  const left = mine.filter(s => s.state === 'left').length;
  return {
    id: `child-${classKey(c)}-${st.id}`,
    studentId: st.id,
    title: st.name,
    sub: dot(
      st.rollNumber != null ? `Roll ${st.rollNumber}` : '',
      `${mine.length - left} of ${plural(mine.length, 'subject')}`,
    ),
    tag: mine.length === 0 ? undefined : left ? `${left} left` : 'Marks done',
    tone: left ? 'amber' : 'green',
    studentResult: {
      examId,
      classId: c.classId ?? '',
      sectionId: c.sectionId ?? null,
      studentId: st.id,
      title: st.name,
      label: c.label,
    },
    only: {
      class: classKey(c),
      marks: mine.length === 0 ? '' : left ? 'left' : 'done',
    },
  };
}

/** How many children have all their marks, and how many still wait for some; a card pressed shows only those. */
const MARKS_CARDS: PFilter = {
  key: 'marks',
  cards: true,
  choices: [
    { id: 'done', name: 'Marks done', tone: 'green' },
    { id: 'left', name: 'Marks left', tone: 'amber' },
  ],
};

/**
 * Class result (2026-12-31, the owner: "class teacher hu to apni class ka result dekh pau, kis teacher ne dala kis ne nahi; ek bachche ke sab number aa
 * gaye to marks done, upar preview"): the classes they are the class teacher of, by subject with its teacher and by student. The report cards
 * (Publish) come on top once every mark is in.
 */
export const classResult: PageDef = {
  title: 'Class result',
  area: 'exams',
  tabs: [
    { key: 'teachers', label: 'Teachers' },
    { key: 'students', label: 'Students' },
  ],
  search: 'Search student',
  searchOn: tab => tab === 'students',
  choices: teacherChoices,
  choiceName: 'Exam',
  async load({ choice, tab }) {
    if (!choice) {
      return { sections: [{ rows: [], empty: 'No exam yet.' }] };
    }
    const { classes } = await read<{ classes: ClassResult[] }>(
      '/exams/teacher/class-results',
      { examId: choice },
    );
    if (classes.length === 0) {
      return {
        sections: [{ rows: [], empty: 'Your class has no paper in this exam.' }],
      };
    }
    const many = classes.length > 1;
    const byStudent = tab === 'students';
    const ready = classes.filter(
      c => c.students.length > 0 && (c.report?.ready || c.report?.published),
    );
    return {
      filters: [
        ...(many
          ? [
              {
                // One class at a time (the owner): the first opens.
                key: 'class',
                choices: classes.map(c => ({
                  id: classKey(c),
                  name: c.label,
                })),
              },
            ]
          : []),
        ...(byStudent ? [MARKS_CARDS] : []),
      ],
      none: byStudent ? 'No student here.' : 'No subject here.',
      sections: [
        ...(byStudent ? [] : reportSection(ready, choice)),
        ...classes.map(c => ({
          // The chip that is on says the class already.
          title: many ? undefined : c.label,
          empty: 'No children in this class yet.',
          rows: byStudent
            ? c.students.map(st => childRow(choice, c, st))
            : c.papers.map(p => subjectRow(choice, c, p)),
        })),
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
      gradeOnly?: boolean;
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
                p.gradeOnly ? 'Grade' : p.maxMarks != null ? `out of ${p.maxMarks}` : '',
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
