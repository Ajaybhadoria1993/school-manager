/** Entering the marks of an exam paper, class by class (docs/exams.md, "Marks and results"; the lock: docs/requests.md). */
import {
  isLocked,
  sureWords,
  type MarkLogLine,
} from '@/features/requests/model';

export interface MarksStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  marks: number | null;
  absent: boolean;
  /** Entered, and the person is held to the rule: changing this child's marks takes a request the school admin accepts (2026-12-08). */
  locked?: boolean;
  /** The lines of a locked child still to be filled (the oral comes later). An older server leaves it out. */
  open?: string[];
  /** Mine to change until then (ISO): I entered them, within 15 minutes. */
  changeableUntil?: string;
  /** Every change of this child's marks, the first entry first. */
  history?: MarkLogLine[];
  /** The grade given instead of a number (2026-12-20); `marks` is then what it counts as. An older server leaves it and `parts` out. */
  grade?: string | null;
  parts?: {
    name: string;
    marks: number | null;
    grade: string | null;
    /** Away for this line only ("Oral"): the others are given. */
    absent?: boolean;
  }[];
}

/** A line of a paper, from the exam timetable ("Written" out of 80); `max` null takes a grade only. */
export interface MarkLine {
  name: string;
  max: number | null;
  /** Held on this day, not the paper's: filled apart from the others. */
  date?: string;
  /** Its day, while it has not come: it cannot be filled yet. */
  opens?: string;
}

/** One of the school's grades: from and to, per cent. */
export interface GradeRange {
  name: string;
  from: number;
  to: number;
}

/** One class's marks sheet of one paper, as `GET /exams/papers/:id/marks` sends it. */
export interface MarksSheet {
  paperId: string;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  date: string;
  startTime: string;
  endTime: string;
  maxMarks: number | null;
  /** The exam timetable says this subject is given as a grade: there is no "out of". An older server leaves it out. */
  gradeOnly?: boolean;
  topic: string | null;
  /** The paper's day has come: marks are entered from that day on. */
  held: boolean;
  canWrite: boolean;
  /** When the marks were first entered and last saved, and by whom; null while nothing is entered. */
  entry: {
    enteredAt: string;
    editedAt: string;
    enteredBy: string;
    editedBy: string;
  } | null;
  /** The server keeps the rule: marks are entered once, and a change takes the school admin's leave; the admin is not held to it. */
  limited: boolean;
  /** The class is published in this exam: what is entered is locked at once, with no 15 minutes. An older server leaves it out. */
  published?: boolean;
  /** What the sheet is out of may still be changed (every mark is inside my own 15 minutes). An older server leaves it out. */
  outOfOpen?: boolean;
  marked: number;
  average: number | null;
  students: MarksStudent[];
  /** Children of the class who do not take this subject, so are not listed. An older server leaves it out. */
  skipped?: number;
  /** The boxes of each child, when the school's marksheet has lines for this subject; none: one box. */
  lines?: MarkLine[];
  /** The school's grades, best first (the school admin sets them). */
  scale?: GradeRange[];
  /** What the boxes take, as the school admin chose ('grades' also where a line of the paper has no marks). An older server leaves it out. */
  give?: 'marks' | 'grades' | 'either';
}

/** Where a class's report cards stand (backend exams/services/published.ts): what still waits, and whether the parents can see them. */
export interface ReportState {
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class's subjects with no paper in the exam: said before publishing, in case one was forgotten. Left out when there is none. */
  noPaper?: string[];
  /** The class teacher (or the school) may publish; a helper teacher only reads. */
  canPublish: boolean;
  /** May take the class back now: once the parents see a result only the school (or whoever sends results) may. An older server leaves it out. */
  canTakeBack?: boolean;
  published: { at: string; by: string } | null;
  /**
   * Since 2026-12-22 parents see a published class child by child, as the school sends each one from the website: how many were sent, of how
   * many. null for a class not published, or published before that rule (every parent sees it). An older server leaves it out.
   */
  sent?: { count: number; of: number } | null;
}

/** One child of a class as the school sends the results home (backend exams/services/release.service.ts). */
export interface ReleaseChild {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  /** `dueNow`: overdue plus due today. */
  fees: { dueNow: number; due: number; hasAccount: boolean };
  /** `withDues`: what was due when the school sent the child anyway. */
  sent: { at: string; by: string; withDues: number } | null;
  /** A teacher changed a mark after the child was sent, so the result was taken back from the parents: to be checked and sent again. */
  marksChanged?: boolean;
}

/** A class's children with their fees and whether each is sent to the parent app (the school admin and the principal only). */
export interface ReleaseSheet {
  exam: { id: string; name: string };
  label: string;
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class's subjects with no paper in the exam: said before sending. Left out when there is none. */
  noPaper?: string[];
  published: { at: string; by: string } | null;
  /** Published before children were sent one by one: every parent already sees it, until the class is taken back. */
  everyoneSees: boolean;
  children: ReleaseChild[];
}

/** "Computer Science has no paper in this exam.", as the website says it. */
export const noPaperLine = (subjects: string[]): string =>
  subjects.length === 1
    ? `${subjects[0]} has no paper in this exam.`
    : `${subjects.slice(0, -1).join(', ')} and ${
        subjects[subjects.length - 1]
      } have no paper in this exam.`;

/** The children who can be sent with nothing to ask: not sent yet, and no fee due (the web's utils/release.ts). */
export const clearOf = (children: readonly ReleaseChild[]): string[] =>
  children.filter(c => !c.sent && c.fees.dueNow <= 0).map(c => c.id);

/** The children not sent yet who owe fees: the school is asked about each of them when it sends. */
export const owingOf = (children: readonly ReleaseChild[]): ReleaseChild[] =>
  children.filter(c => !c.sent && c.fees.dueNow > 0);

/** One child's report card, as far as the app lays it out. */
export interface ReportCardData {
  school: { name: string; address: string | null };
  year: { name: string };
  exam: { name: string };
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    rollNumber: number | null;
    className: string | null;
    sectionName: string | null;
    sectionCount: number;
  };
  subjects: {
    subject: string;
    marks: number | null;
    outOf: number;
    absent: boolean;
    passed: boolean | null;
    /** The grade the teacher gave instead of marks: shown in place of the number. */
    given?: string;
    /** The lines of the paper the child was away for ("Oral"), the others being given. */
    absentIn?: string[];
    /** Lines given as a grade beside others in marks ("Oral A"). */
    gradesIn?: string[];
  }[];
  totals: {
    marks: number;
    outOf: number;
    percent: number;
    grade: string;
    result: 'pass' | 'fail' | 'awaited';
  } | null;
  attendance: { present: number; days: number; percent: number | null };
  classTeacher: string | null;
  remark: string | null;
  principalName: string | null;
}

export interface ClassReportCards {
  report: ReportState;
  /** The caller may write the remarks now: a published class is shut for its class teacher, never for the school. */
  canRemark: boolean;
  items: ReportCardData[];
}

export interface SheetRef {
  paperId: string;
  classId: string;
  sectionId: string | null;
}

/** One box as typed: a number, or a grade. */
export interface Box {
  marks: string;
  grade: string | null;
  /** Away for this line only; what was typed stays. */
  absent?: boolean;
}

/** What a teacher has typed for one child and not saved yet; `parts` follow the sheet's lines. */
export interface Entry extends Partial<Pick<Box, 'grade'>> {
  marks: string;
  /** Away for the whole paper, on a sheet with one box. On a sheet with lines each line says it (`allAbsent`). */
  absent: boolean;
  parts?: Box[];
}

const boxOf = (marks: number | null, grade: string | null): Box => ({
  marks: grade || marks === null ? '' : String(marks),
  grade,
});

/** One line Absent, or not: what was typed stays. */
export const lineAbsent = ({ marks, grade }: Box, absent: boolean): Box => ({
  marks,
  grade,
  ...(absent ? { absent } : {}),
});

/** "Oral absent": the lines of a split paper a child was away for, the others being given. */
export const absentInText = (names?: readonly string[]): string | null =>
  names && names.length > 0 ? `${names.join(', ')} absent` : null;

export const savedEntry = (s: Omit<AskedMarks['student'], 'id'>, lines: MarkLine[] = []): Entry => ({
  ...boxOf(s.marks, s.grade ?? null),
  absent: s.absent && lines.length === 0,
  ...(lines.length > 0
    ? {
        parts: lines.map(line => {
          const p = s.parts?.find(x => x.name === line.name);
          return lineAbsent(
            boxOf(p?.marks ?? null, p?.grade ?? null),
            s.absent || !!p?.absent,
          );
        }),
      }
    : {}),
});

const hasValue = (b: Box | Entry) => !!b.absent || b.marks !== '' || !!b.grade;

/** Away for the paper: for every line whose day has come. */
export const allAbsent = (e: Entry, lines: MarkLine[] = []): boolean => {
  const held = lines.flatMap((line, i) =>
    line.opens ? [] : [!!e.parts?.[i]?.absent],
  );
  return lines.length === 0
    ? e.absent
    : held.length > 0 && held.every(Boolean);
};

/**
 * The Absent box ticked or unticked: what was typed stays in the boxes (hidden while the child is absent), so unticking by mistake loses
 * nothing. An absent child is sent as absent only, whatever the boxes hold. On a sheet with lines it is every line whose day has come.
 */
export const withAbsent = (
  e: Entry,
  absent: boolean,
  lines: MarkLine[] = [],
): Entry =>
  lines.length === 0
    ? { ...e, absent }
    : {
        ...e,
        parts: lines.map((line, i) =>
          lineAbsent(
            e.parts?.[i] ?? { marks: '', grade: null },
            !line.opens && absent,
          ),
        ),
      };

/** Whether anything is written for the child: marks, a grade, or Absent. */
export const isFilled = (e: Entry) =>
  e.absent || (e.parts ? e.parts.some(hasValue) : hasValue(e));

/** Whether a line of a child can be written: its day has come, and the child is open or that line still is (the oral of a child whose written is locked). */
export const lineOpen = (
  s: Pick<MarksStudent, 'open'>,
  line: MarkLine,
  childOpen: boolean,
) => !line.opens && (childOpen || !!s.open?.includes(line.name));

/** What is wrong with the lines as typed; null when they can be saved. A child's lines are filled all, or none; lines held on different days are filled apart. */
export function linesProblem(
  lines: MarkLine[],
  entries: Entry[],
): string | null {
  const apart = lines.some(l => l.date);
  for (const e of entries) {
    const boxes = e.parts ?? [];
    if (e.absent || !boxes.some(hasValue)) {
      continue;
    }
    if (!apart && boxes.some(b => !hasValue(b))) {
      return 'Fill every box of a child, or leave all of them empty';
    }
    for (let i = 0; i < boxes.length; i += 1) {
      const { marks, grade, absent } = boxes[i];
      const { name, max } = lines[i];
      if (absent || grade || max === null || marks === '') {
        continue;
      }
      if (!isHalfMark(Number(marks))) {
        return 'Marks are whole or half marks';
      }
      if (Number(marks) > max) {
        return `${name} is out of ${max}`;
      }
    }
  }
  return null;
}

/** One child as the server takes them. A grade is said only where one is chosen now or was saved. */
export function sendOf(
  s: Pick<MarksStudent, 'id' | 'grade'>,
  e: Entry,
  lines: MarkLine[] = [],
): SentMarks {
  const num = (b: Box | Entry) =>
    b.grade || b.marks === '' ? null : Number(b.marks);
  if (lines.length > 0 && !e.absent) {
    return {
      studentId: s.id,
      marks: null,
      absent: false,
      parts: lines.map((line, i) => {
        const b = e.parts?.[i] ?? { marks: '', grade: null };
        return b.absent
          ? { name: line.name, marks: null, grade: null, absent: true }
          : { name: line.name, marks: num(b), grade: b.grade, absent: false };
      }),
    };
  }
  return {
    studentId: s.id,
    marks: e.absent ? null : num(e),
    absent: e.absent,
    ...(!e.absent && (e.grade || s.grade) ? { grade: e.grade ?? null } : {}),
  };
}

export interface SentMarks {
  studentId: string;
  marks: number | null;
  absent: boolean;
  grade?: string | null;
  parts?: {
    name: string;
    marks: number | null;
    grade: string | null;
    absent?: boolean;
  }[];
}

/** Only digits and one point, six letters at most. */
export const markText = (v: string) => v.replace(/[^\d.]/g, '').slice(0, 6);

/** Whole or half marks only (44.5 yes, 33.3 no). */
export const isHalfMark = (n: number) =>
  Number.isFinite(n) && n >= 0 && (n * 2) % 1 === 0;

/** What is wrong with the sheet as typed, in words; null when it can be saved. */
export function sheetProblem(outText: string, entries: Entry[]): string | null {
  const out = Number(outText);
  if (outText === '') {
    return 'Write what the paper is out of';
  }
  if (!Number.isInteger(out) || out < 1 || out > 1000) {
    return 'Out of is a whole number from 1 to 1000';
  }
  const typed = entries.filter(e => !e.absent && e.marks !== '');
  if (typed.some(e => !isHalfMark(Number(e.marks)))) {
    return 'Marks are whole or half marks';
  }
  if (typed.some(e => Number(e.marks) > out)) {
    return `Marks are out of ${out}`;
  }
  return null;
}

/** The child whose marks are asked to be changed, with the boxes of their sheet. */
export interface AskedMarks {
  student: Pick<MarksStudent, 'id' | 'name' | 'marks' | 'absent' | 'grade' | 'parts'>;
  lines: MarkLine[];
  outOf: number | null;
  scale: GradeRange[];
  byGrade: boolean;
}

/** What a child has now, in words: "40 / 50", "Grade A", "Written 60, Oral Absent", "Absent". */
export function marksWords(s: AskedMarks['student'], outOf: number | null) {
  if (s.absent) {
    return 'Absent';
  }
  const parts = (s.parts ?? []).filter(
    p => p.absent || p.marks !== null || p.grade,
  );
  if (parts.length > 0) {
    return parts
      .map(p => `${p.name} ${p.absent ? 'Absent' : p.grade ?? p.marks}`)
      .join(', ');
  }
  if (s.grade) {
    return `Grade ${s.grade}`;
  }
  return s.marks === null ? '–' : `${s.marks}${outOf ? ` / ${outOf}` : ''}`;
}

/** What stops the new marks of a request from being sent; null when they can be. */
export function newMarksProblem(
  { student, lines, outOf }: AskedMarks,
  e: Entry,
): string | null {
  const same =
    JSON.stringify(sendOf(student, e, lines)) ===
    JSON.stringify(sendOf(student, savedEntry(student, lines), lines));
  if (!isFilled(e) || same) {
    return 'Write the new marks';
  }
  if (lines.length > 0) {
    return linesProblem(lines, [e]);
  }
  return e.absent || e.grade || outOf === null
    ? null
    : sheetProblem(String(outOf), [e]);
}

const PUBLISHED_SURE =
  "Check that these marks are right before you save. This class is published, so once saved they cannot be changed without the school admin's permission.";

/**
 * What Save says first, so the marks are checked once more (2026-12-08, the owner: "1 baar daal paye dusri baar m admins permission"; since
 * 2026-12-29 free for 15 minutes): then a child's marks are changed only with the school admin's leave. The admin is only asked to check.
 */
export function confirmWords(sheet: Pick<MarksSheet, 'limited' | 'published'>): {
  title: string;
  message: string;
} {
  return sheet.limited
    ? { title: 'Are you sure?', message: sheet.published ? PUBLISHED_SURE : sureWords('these marks', true) }
    : {
        title: 'Save the marks?',
        message: 'Please check every child once before saving.',
      };
}

/** The out-of stays as it is once a child's marks are past their 15 minutes, for whoever is held to the rule (the server: MARKS_LOCKED). */
export const outOfLocked = (
  sheet: Pick<MarksSheet, 'limited' | 'students' | 'outOfOpen'>,
) =>
  sheet.limited && (sheet.outOfOpen === false || sheet.students.some(isLocked));

/**
 * Nothing typed differs from the saved sheet (2026-12-08, the owner chose this): Save then says so instead of asking. The server does not
 * count such a save as the teacher's change either.
 */
export function nothingChanged(
  students: readonly MarksStudent[],
  typed: Readonly<Record<string, Entry>>,
  out: string,
  savedOut: string,
  lines: MarkLine[] = [],
): boolean {
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  if (num(out) !== num(savedOut)) {
    return false;
  }
  const same = (a: Box | Entry, b: Box | Entry | undefined) =>
    !!a.absent === !!b?.absent &&
    num(a.marks) === num(b?.marks ?? '') &&
    (a.grade ?? null) === (b?.grade ?? null);
  return students.every(s => {
    const now = typed[s.id];
    if (!now) {
      return true;
    }
    const was = savedEntry(s, now.parts ? lines : []);
    if (now.absent || was.absent) {
      return now.absent === was.absent;
    }
    return now.parts
      ? now.parts.every((box, i) => same(box, was.parts?.[i]))
      : same(now, was);
  });
}
