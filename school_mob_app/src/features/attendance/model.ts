import { addDays, shortDay } from '@/core/utils/dates';
/** The day of every class, as `GET /attendance/students/day` sends it. */

export type Mark = 'present' | 'absent' | 'late' | 'leave';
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
  reason: string | null;
  leave?: LeaveInfo;
}

export interface DayGroup {
  classId: string;
  sectionId: string | null;
  label: string;
  classTeacher: { id: string; name: string } | null;
  motherWay?: true;
  /** The class teacher saved the day; otherwise nothing is a mark yet. */
  saved: boolean;
  total: number;
  counts: MarkCounts;
  students: DayLine[];
}

export interface StudentsDay {
  date: string;
  holiday: { title: string } | null;
  groups: DayGroup[];
  summary: {
    students: number;
    classes: number;
    taken: number;
    counts: MarkCounts;
  };
}

/** The website's two answers: late came to school, leave did not. */
export const cameCount = (c: MarkCounts) => c.present + c.late;
export const missedCount = (c: MarkCounts) => c.absent + c.leave;

export const MARK_LETTER: Record<Mark, string> = {
  present: 'P',
  absent: 'A',
  late: 'L',
  leave: 'Lv',
};

export const MARK_WORD: Record<Mark, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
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

export type RegisterSpan = 'week' | 'month' | 'last';

export const SPAN_WORD: Record<RegisterSpan, string> = {
  week: 'This week',
  month: 'This month',
  last: 'Last month',
};

/** The first and last day a span covers (a week starts on Monday; never past today). */
export function spanDays(span: RegisterSpan, today: string) {
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (span === 'week') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    return { from: addDays(today, -((weekday + 6) % 7)), to: today };
  }
  if (span === 'month') {
    return { from: `${y}-${pad(m)}-01`, to: today };
  }
  const first = m === 1 ? `${y - 1}-12-01` : `${y}-${pad(m - 1)}-01`;
  return { from: first, to: addDays(`${y}-${pad(m)}-01`, -1) };
}
