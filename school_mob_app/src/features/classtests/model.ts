/** Class tests on the phone (2026-12-09): a teacher's own test of a class, set from the app, its marks entered and read (docs/exams.md, Round 13). */

export interface TestUnit {
  classId: string;
  sectionId: string | null;
  label: string;
  subjects: { id: string; name: string }[];
}

export interface TestStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber?: number | null;
  marks: number | null;
  absent: boolean;
}

/** One test with its children, as `GET /classroom/tests/:id` sends it. */
export interface TestSheet {
  id: string;
  subjectName: string;
  topic: string;
  date: string;
  maxMarks: number;
  label: string;
  /** The person may enter this test's marks (its subject's teacher, the class teacher, the school). */
  canWrite: boolean;
  classId?: string;
  /** Marks entered for the children in the class now. */
  marked: number;
  /** Any marks at all, also a child's who has left: such a test is not taken away. */
  hasMarks?: boolean;
  /** Its day is no longer a school day: the holiday's name. */
  holiday?: string | null;
  average: number | null;
  /** Changes left for marks already in (2026-12-18: they go in once, change twice, then are final). Missing from an older server. */
  editsLeft?: number;
  /** Marks are in and no change is left. */
  locked?: boolean;
  /** The day, topic and size may still be changed: no marks in and the day has not passed. */
  detailsOpen?: boolean;
  students: TestStudent[];
}

/** A day a test may not stand on, with why and its words. */
export interface DayOff {
  date: string;
  reason: string;
  message?: string;
}

export interface NewTest {
  classId: string;
  sectionId: string | null;
  subjectId: string;
  date: string;
  topic: string;
  maxMarks: number;
}

/** What a teacher has typed for one child and not saved yet. */
export interface TestEntry {
  marks: string;
  absent: boolean;
}

export const savedTestEntry = (s: TestStudent): TestEntry => ({
  marks: s.marks === null ? '' : String(s.marks),
  absent: s.absent,
});

export const unitKey = (u: { classId: string; sectionId: string | null }) =>
  `${u.classId}:${u.sectionId ?? 'none'}`;

export type NewTestProblems = Partial<
  Record<'unit' | 'subject' | 'date' | 'topic' | 'out', string>
>;

/** What is missing in the form of a new test, in the words of the website; empty when it can be sent. */
export function newTestProblems(form: {
  unit: string;
  subjectId: string;
  date: string;
  topic: string;
  out: string;
  /** Today, to refuse a day that has passed (2026-12-13). */
  today?: string;
  /** The day a test being changed already stands on: it may stay there. */
  was?: string;
  /** Why the chosen day has no school ("Sunday", "Weekly off", a holiday's name, an event); nothing on a school day. */
  off?: string;
  /** The server's words for that day ("19 Dec has Sports Day"); without them the old no-school line is said. */
  offWords?: string;
}): NewTestProblems {
  const found: NewTestProblems = {};
  const out = Number(form.out);
  if (!form.unit) {
    found.unit = 'Choose the class';
  }
  if (!form.subjectId) {
    found.subject = 'Choose the subject';
  }
  if (!form.date) {
    found.date = 'Choose the test day';
  } else if (form.today && form.date < form.today && form.date !== form.was) {
    found.date = 'That day has passed: choose today or a later day';
  } else if (form.off && form.date !== form.was) {
    found.date = form.offWords
      ? `${form.offWords}: choose another day`
      : `No school that day (${form.off}): choose another day`;
  }
  if (!form.topic.trim()) {
    found.topic = 'Write the topic';
  }
  if (!Number.isInteger(out) || out < 1 || out > 1000) {
    found.out = '1 to 1000';
  }
  return found;
}

const entered = (s: TestStudent) => s.absent || s.marks !== null;

/** Whether any child has a mark (or absent) in already: the marks have changes to count. */
export const hasEnteredMarks = (students: TestStudent[]) =>
  students.some(entered);

/** Under the marks of a test that has some: how many changes are left, or that they are final. Nothing from an older server. */
export function editsLine(t: {
  editsLeft?: number;
  locked?: boolean;
}): string | null {
  if (t.locked) {
    return 'The marks are final';
  }
  if (t.editsLeft === undefined) {
    return null;
  }
  return `${t.editsLeft} ${t.editsLeft === 1 ? 'change' : 'changes'} left`;
}

/** Whether Save would change a mark that is already in (a number, or absent): it uses one of the changes. */
export function changesMarksIn(
  students: TestStudent[],
  typed: (s: TestStudent) => TestEntry,
): boolean {
  return students.some(s => {
    if (!entered(s)) {
      return false;
    }
    const e = typed(s);
    const was = savedTestEntry(s);
    return e.absent !== was.absent || (!e.absent && e.marks !== was.marks);
  });
}

/** What a change to marks already in leaves after it: the question before Save. */
export function changeAfter(editsLeft: number | undefined): string {
  const after = (editsLeft ?? 2) - 1;
  if (after <= 0) {
    return 'After this the marks are final.';
  }
  return `After this, ${after} more ${after === 1 ? 'change' : 'changes'}.`;
}

/** What is wrong with the marks as typed, in words; null when they can be saved. */
export function testMarksProblem(
  maxMarks: number,
  entries: TestEntry[],
): string | null {
  const typed = entries.filter(e => !e.absent && e.marks !== '');
  if (typed.some(e => Number.isNaN(Number(e.marks)))) {
    return 'Marks must be numbers';
  }
  if (typed.some(e => Number(e.marks) > maxMarks)) {
    return `Marks are out of ${maxMarks}`;
  }
  return null;
}
