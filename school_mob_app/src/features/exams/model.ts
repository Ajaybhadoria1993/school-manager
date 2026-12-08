/** Entering the marks of an exam paper, class by class (docs/exams.md, "Marks and results"). */

export interface MarksStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  marks: number | null;
  absent: boolean;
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
  /** The server keeps the rule: a teacher enters once and changes once; the school is not held to it. */
  limited: boolean;
  editsLeft: number;
  locked: boolean;
  marked: number;
  average: number | null;
  students: MarksStudent[];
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
 * What Save says first, so the teacher checks the marks once more: a teacher enters the marks once and may change them once (the server keeps
 * the rule). The first save leaves one change; the change is the last.
 */
export function confirmWords(
  sheet: Pick<MarksSheet, 'entry' | 'limited' | 'editsLeft'>,
): { title: string; message: string } {
  if (!sheet.limited) {
    return {
      title: 'Save the marks?',
      message: 'Please check every child once before saving.',
    };
  }
  const after = sheet.entry ? sheet.editsLeft - 1 : sheet.editsLeft;
  if (after <= 0) {
    return {
      title: 'This is the last change',
      message:
        'After saving, these marks cannot be edited again. Please check every child once.',
    };
  }
  return {
    title: 'Save the marks?',
    message:
      'Please check every child once. After saving you can change the marks one more time, and then they are locked.',
  };
}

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
