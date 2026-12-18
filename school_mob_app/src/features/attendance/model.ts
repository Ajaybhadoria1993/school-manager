import { shortDay } from '@/core/utils/dates';
/** The day of every class, as `GET /attendance/students/day` sends it. */

export type Mark = 'present' | 'absent' | 'late' | 'half_day' | 'leave';
export type MarkCounts = Record<Mark, number>;

/** A child on leave: from which day to which, how many days, and why (the server says it to the class teacher, the school and the teachers of the class). */
export interface LeaveInfo {
  /** Only on the class teacher’s sheet. */
  id?: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  appliedBy?: string;
  /** The school wrote it and the caller may take it away. */
  removable?: boolean;
}

/** “6 Dec to 8 Dec (3 days)”, or “6 Dec (1 day)”. */
export const leaveWords = (
  l: Pick<LeaveInfo, 'fromDate' | 'toDate' | 'days'>,
) =>
  `${shortDay(l.fromDate)}${
    l.toDate === l.fromDate ? '' : ` to ${shortDay(l.toDate)}`
  } (${l.days} ${l.days === 1 ? 'day' : 'days'})`;

export interface DayLine {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  /** The child's place in the whole class: shown when there is no roll number. */
  position: number;
  status: Mark;
  /** The day was saved with no mark for this child (they joined after it). */
  unmarked?: true;
  /** A half day: how many periods the child was there. */
  periods?: number | null;
  reason: string | null;
  leave?: LeaveInfo;
}

export interface DayGroup {
  classId: string;
  sectionId: string | null;
  label: string;
  classTeacher: { id: string; name: string } | null;
  motherWay?: true;
  /** The teacher the day's attendance is handed to, when it is. */
  given?: Given;
  /** The class teacher saved the day; otherwise nothing is a mark yet. */
  saved: boolean;
  total: number;
  counts: MarkCounts;
  students: DayLine[];
}

/** Whom a day's attendance is handed to; `until`: the last day, when it runs beyond that day. */
export interface Given {
  id: string;
  name: string;
  until?: string | null;
}

/** `GET /classroom/attendance/access`: whom a class's day is with, and who can be chosen. */
export interface AttendanceAccess {
  label: string;
  given: Given | null;
  teachers: { id: string; name: string }[];
}

export interface StudentsDay {
  date: string;
  holiday: { title: string } | null;
  /** This reader may hand a class's attendance of this day to a teacher. */
  canGive?: true;
  groups: DayGroup[];
  summary: {
    students: number;
    classes: number;
    taken: number;
    counts: MarkCounts;
  };
}

/** The website's two answers: late and half day came to school, leave did not. */
export const cameCount = (c: MarkCounts) =>
  c.present + c.late + (c.half_day ?? 0);
export const missedCount = (c: MarkCounts) => c.absent + c.leave;

export const MARK_LETTER: Record<Mark, string> = {
  present: 'P',
  absent: 'A',
  late: 'L',
  half_day: 'H',
  leave: 'Lv',
};

/** A mark only being read: a child who came late is present too. */
export const seenLetter = (mark: Mark) =>
  mark === 'late' ? 'P·L' : MARK_LETTER[mark];

/** "4 periods", for a half day; empty when not written. */
export const periodWords = (periods: number | null | undefined) =>
  periods ? `${periods} ${periods === 1 ? 'period' : 'periods'}` : '';

export const MARK_WORD: Record<Mark, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  half_day: 'Half day',
  leave: 'On leave',
};

export const isSunday = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

export function dayParams(
  date: string,
  classId: string | null,
  search: string,
) {
  const q = search.trim();
  return {
    date,
    ...(classId ? { classId } : {}),
    ...(q ? { search: q } : {}),
  };
}

/** The register of one class over some days, as `GET /classroom/attendance/register` sends it. */
export interface RegisterRecord {
  date: string;
  status: Mark;
  periods?: number | null;
}

export interface RegisterStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  records: RegisterRecord[];
  tally: MarkCounts & { days: number; percent: number | null };
}

export interface Register {
  label: string;
  from: string;
  to: string;
  days: {
    date: string;
    weekday: string;
    holiday: string | null;
    taken: boolean;
  }[];
  students: RegisterStudent[];
  summary: MarkCounts & { students: number; percent: number | null };
}
