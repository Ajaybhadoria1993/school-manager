/** Entering the marks of an exam paper, class by class (docs/exams.md, "Marks and results"; the lock: docs/requests.md). */
import { sureWords } from '@/features/requests/model';

export interface MarksStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  marks: number | null;
  absent: boolean;
  /** Entered, and the person is held to the rule: changing this child's marks takes a request the school admin accepts (2026-12-08). */
  locked?: boolean;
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
  marked: number;
  average: number | null;
  students: MarksStudent[];
}

/** Where a class's report cards stand (backend exams/services/published.ts): what still waits, and whether the parents can see them. */
export interface ReportState {
  ready: boolean;
  waiting: { subject: string; left: number }[];
  /** The class teacher (or the school) may publish; a helper teacher only reads. */
  canPublish: boolean;
  published: { at: string; by: string } | null;
}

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
    grade: string | null;
    passed: boolean | null;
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
  rank: { position: number; of: number } | null;
  remark: string | null;
  principalName: string | null;
}

export interface ClassReportCards {
  report: ReportState;
  items: ReportCardData[];
}

export interface SheetRef {
  paperId: string;
  classId: string;
  sectionId: string | null;
}

/** What a teacher has typed for one child and not saved yet. */
export interface Entry {
  marks: string;
  absent: boolean;
}

export const savedEntry = (s: MarksStudent): Entry => ({
  marks: s.marks === null ? '' : String(s.marks),
  absent: s.absent,
});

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

/**
 * What Save says first, so the marks are checked once more (2026-12-08, the owner: "1 baar daal paye dusri baar m admins permission"): once
 * saved, a child's marks are changed only with the school admin's leave. The admin is only asked to check.
 */
export function confirmWords(sheet: Pick<MarksSheet, 'limited'>): {
  title: string;
  message: string;
} {
  return sheet.limited
    ? { title: 'Are you sure?', message: sureWords('these marks', true) }
    : {
        title: 'Save the marks?',
        message: 'Please check every child once before saving.',
      };
}

/** The out-of stays as it is once a child's marks are in, for whoever is held to the rule (the server: MARKS_LOCKED). */
export const outOfLocked = (sheet: Pick<MarksSheet, 'limited' | 'students'>) =>
  sheet.limited && sheet.students.some(s => s.locked);

/**
 * Nothing typed differs from the saved sheet (2026-12-08, the owner chose this): Save then says so instead of asking. The server does not
 * count such a save as the teacher's change either.
 */
export function nothingChanged(
  students: readonly MarksStudent[],
  typed: Readonly<Record<string, Entry>>,
  out: string,
  savedOut: string,
): boolean {
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  if (num(out) !== num(savedOut)) {
    return false;
  }
  return students.every(s => {
    const now = typed[s.id];
    if (!now) {
      return true;
    }
    const was = savedEntry(s);
    if (now.absent || was.absent) {
      return now.absent === was.absent;
    }
    return num(now.marks) === num(was.marks);
  });
}
