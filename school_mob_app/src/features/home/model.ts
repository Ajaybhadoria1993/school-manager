/** Shapes of the answers the home pages read (mirrors FrontEnd-React/src/types). */
import type { Tone } from '@/core/theme/theme';
import { clock12, toMinutes } from '@/core/utils/dates';
import { rupees } from '@/features/pages/format';
import type { IconName } from '@/shared/ui/Icon';

export type DayStatus =
  | 'present'
  | 'late'
  | 'half_day'
  | 'absent'
  | 'leave'
  | 'off'
  | 'holiday'
  | 'no_login'
  | 'pending'
  | 'upcoming'
  | 'before'
  | 'added_late';

/** A teacher's or staff member's own day (`GET /attendance/{teachers|staff}/me`). */
export interface MyDay {
  date: string;
  status: DayStatus;
  checkedInTime: string | null;
  checkedOutTime?: string | null;
  /** Why they left early, on a half day. */
  leftReason?: string | null;
  lateByMinutes: number | null;
  school: { start: string | null; end: string | null };
  canCheckIn: boolean;
  why: string | null;
  alreadyMarked?: boolean;
  /** Inside an approved leave: marking asks a second tick (2026-12-08). */
  onLeave?: boolean;
  /** How the school marks: the button, or a scan of its QR (then no button). */
  method?: 'button' | 'qr';
  scanOut?: boolean;
  /** Until when their own present mark can be taken back (ISO), or null. */
  undoUntil?: string | null;
}

/** What a scan of the school's QR did (`POST /attendance/qr/scan`). */
export interface ScanResult {
  action: 'in' | 'out' | 'already_in';
  date: string;
  time: string;
  lateByMinutes: number;
  name: string;
  schoolName: string;
  branchName: string | null;
}

/** The big line after a scan. */
export function scanWords(scan: ScanResult): { title: string; detail: string } {
  const at = clock12(scan.time);
  if (scan.action === 'out') {
    return { title: `Left at ${at}`, detail: 'Have a good day.' };
  }
  if (scan.action === 'already_in') {
    return {
      title: `Already present since ${at}`,
      detail: 'Nothing new was marked.',
    };
  }
  return {
    title: `Present at ${at}`,
    detail:
      scan.lateByMinutes > 0 ? `Late by ${scan.lateByMinutes} min` : 'On time.',
  };
}

const DAY_LOOK: Record<DayStatus, { label: string; tone: Tone }> = {
  present: { label: 'Present', tone: 'green' },
  late: { label: 'Present · Late', tone: 'amber' },
  half_day: { label: 'Half day', tone: 'violet' },
  absent: { label: 'Absent', tone: 'red' },
  leave: { label: 'On leave', tone: 'sky' },
  off: { label: 'Day off', tone: 'grey' },
  holiday: { label: 'Holiday', tone: 'violet' },
  no_login: { label: 'Not counted', tone: 'grey' },
  pending: { label: 'Not marked yet', tone: 'amber' },
  upcoming: { label: 'Not marked yet', tone: 'grey' },
  before: { label: 'Not counted', tone: 'grey' },
  added_late: { label: 'Not counted', tone: 'grey' },
};

export const dayLook = (status: DayStatus) => DAY_LOOK[status] ?? DAY_LOOK.off;

/** The big line of the card, and the small one under it. */
export function dayWords(day: MyDay): { title: string; detail: string | null } {
  const { label } = dayLook(day.status);
  const title = day.checkedInTime
    ? `${label} · ${clock12(day.checkedInTime)}`
    : label;
  const late =
    day.checkedInTime && day.lateByMinutes != null && day.lateByMinutes > 0
      ? `Late by ${day.lateByMinutes} min`
      : null;
  const hours =
    day.school.start && day.school.end
      ? `School ${clock12(day.school.start)} to ${clock12(day.school.end)}`
      : null;
  if (day.status === 'half_day') {
    const left = [
      day.checkedOutTime ? `Left at ${clock12(day.checkedOutTime)}` : null,
      day.leftReason,
    ]
      .filter(Boolean)
      .join(' · ');
    return { title, detail: left || hours };
  }
  return { title, detail: late ?? day.why ?? hours };
}

export interface Lesson {
  classId: string;
  sectionId: string | null;
  label: string;
  subjectName: string;
  inPlaceOf?: string;
  takenBy?: string;
  exam?: string;
}

export interface PeriodRow {
  kind: 'period' | 'break' | string;
  label: string;
  start: string;
  end: string;
  period: number | null;
  lessons: Lesson[];
}

/** One day of a teacher's periods (`GET /timetable/my-day`). */
export interface PeriodsDay {
  date: string;
  holiday: string | null;
  off: boolean;
  rows: PeriodRow[];
}

export interface PeriodLine {
  key: string;
  badge: string;
  title: string;
  sub: string;
  now: boolean;
  pill: { text: string; tone: Tone } | null;
}

/** The day's periods as lines; breaks are left out. `minutes`: now, or null for another day. */
export function periodLines(
  day: PeriodsDay,
  minutes: number | null,
): PeriodLine[] {
  return day.rows
    .filter(row => row.kind === 'period')
    .map((row, index) => {
      const going =
        minutes != null &&
        toMinutes(row.start) <= minutes &&
        minutes < toMinutes(row.end);
      const over = minutes != null && toMinutes(row.end) <= minutes;
      const lesson = row.lessons[0];
      const time = `${clock12(row.start)} – ${clock12(row.end)}`;
      const pill: PeriodLine['pill'] = lesson?.exam
        ? { text: 'Exam', tone: 'violet' }
        : lesson?.takenBy
        ? { text: lesson.takenBy, tone: 'grey' }
        : going
        ? { text: 'Now', tone: 'amber' }
        : lesson?.inPlaceOf
        ? { text: 'Arrangement', tone: 'sky' }
        : over && lesson
        ? { text: 'Done', tone: 'green' }
        : null;
      return {
        key: `${row.start}-${index}`,
        badge: `P${row.period ?? index + 1}`,
        title: lesson
          ? row.lessons.map(l => `${l.label} · ${l.subjectName}`).join(', ')
          : 'Free period',
        sub: lesson?.inPlaceOf ? `${time} · for ${lesson.inPlaceOf}` : time,
        now: going,
        pill,
      };
    });
}

/** An oral or a practical I take today, one for each class (`GET /exams/teacher/today`). */
export interface ExamPartToday {
  paperId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  exam: { id: string; name: string };
  subject: { id: string; name: string };
  /** "Oral", "Practical". */
  part: string;
  startTime: string;
  endTime: string;
}

/** "Oral today", or "Oral and Practical today". */
export const partsTodayTitle = (items: readonly ExamPartToday[]): string =>
  `${[...new Set(items.map(i => i.part))].join(' and ')} today`;

export interface CalendarItem {
  id?: string;
  title: string;
  kind: string;
  startDate: string;
  endDate: string;
  detail?: string;
}

export type AttentionKind =
  | 'teachers_absent'
  | 'teachers_not_marked'
  | 'attendance_pending'
  | 'staff_leave_pending'
  | 'leave_pending'
  | 'no_class_teacher'
  | 'full_sections'
  | 'fees_late'
  | 'cheques_pending'
  | 'followups_due'
  | 'salary_pending';

/** The parts of `GET /dashboard/school` the app shows. */
export interface SchoolDashboard {
  date: string;
  classes: number;
  students: { total: number };
  people: { teachers: number; staff: number };
  attendance: {
    working: boolean;
    holiday: string | null;
    students: {
      present: number;
      late: number;
      half_day?: number;
      absent: number;
      leave: number;
      percent: number | null;
      classesTaken: number;
      classesTotal: number;
    };
    teachers: {
      total: number;
      present: number;
      late: number;
      half_day?: number;
      absent: number;
    };
  };
  attention: { kind: AttentionKind; count: number; amount?: number }[];
  upcoming: CalendarItem[];
  academicYear?: { id: string; name: string } | null;
  /** The days asked (today when none), each figure with the same number of days just before (the website's dashboard, 2026-12-07). */
  period?: {
    from: string;
    to: string;
    /** The school's working days among the days asked (timings and holidays). */
    workingDays: number;
    students: { admitted: number; admittedBefore: number };
    attendance: {
      present: number;
      late: number;
      half_day?: number;
      absent: number;
      leave: number;
      percent: number | null;
      before: { absent: number; percent: number | null };
    };
    teachers: {
      present: number;
      late: number;
      half_day?: number;
      absent: number;
      percent: number | null;
      before: { percent: number | null };
    };
    absentClasses: {
      classId: string;
      name: string;
      absent: number;
      marks: number;
    }[];
  };
}

/** The day book's sums of some days. */
export interface MoneyTotals {
  fees: number;
  refunds: number;
  expenses: number;
  salary: number;
  /** Events and functions (2026-12-07): apart from the fees. */
  events?: number;
  in: number;
  out: number;
  net: number;
}

/** The money and the inquiries of the days picked (GET /dashboard/school/office); a part this person may not open is null. */
export interface SchoolOffice {
  from: string;
  to: string;
  money: {
    totals: MoneyTotals;
    before: MoneyTotals;
    spentOn: { head: string; amount: number }[];
  } | null;
  inquiries: {
    asked: number;
    askedBefore: number;
    admitted: number;
    admittedBefore: number;
  } | null;
}

/** Where a teacher or a staff member is today; "not_in": a working day with no mark yet. */
export type PersonToday =
  | 'present'
  | 'late'
  | 'half_day'
  | 'absent'
  | 'leave'
  | 'not_in';

export interface PeopleToday {
  total: number;
  counts: Record<PersonToday, number>;
  people: {
    id: string;
    name: string;
    post: string | null;
    status: PersonToday;
    time: string | null;
    lateBy: number | null;
  }[];
}

/** The front desk's day (GET /dashboard/reception); a part this person may not open is null. */
export interface ReceptionDashboard {
  date: string;
  day: {
    working: boolean;
    holiday: string | null;
    start: string | null;
    end: string | null;
  };
  students: {
    total: number;
    classes: number;
    taken: number;
    counts: {
      present: number;
      late: number;
      half_day?: number;
      absent: number;
      leave: number;
    };
    notTaken: string[];
    absent: {
      id: string;
      name: string;
      admissionNumber: string;
      className: string;
      reason: string | null;
      parent: { name: string; relation: string; mobile: string | null } | null;
    }[];
  } | null;
  teachers: PeopleToday | null;
  staff: PeopleToday | null;
  inquiries: {
    today: number;
    followUpsDue: number;
    followUps: {
      id: string;
      number: string;
      parentName: string;
      childName: string;
      className: string | null;
      mobile: string;
      nextFollowUp: string;
    }[];
  } | null;
  fees: { collected: number; receipts: number } | null;
  upcoming: CalendarItem[] | null;
}

export const PERSON_LOOK: Record<PersonToday, { label: string; tone: Tone }> = {
  present: { label: 'In', tone: 'green' },
  late: { label: 'Present · Late', tone: 'amber' },
  half_day: { label: 'Half day', tone: 'blue' },
  absent: { label: 'Absent', tone: 'red' },
  leave: { label: 'On leave', tone: 'violet' },
  not_in: { label: 'Not in yet', tone: 'grey' },
};

/** "4 not in yet · 2 away", or "Everyone is in". */
export const peopleHint = (d: PeopleToday) =>
  [
    d.counts.not_in && `${d.counts.not_in} not in yet`,
    d.counts.absent + d.counts.leave &&
      `${d.counts.absent + d.counts.leave} away`,
  ]
    .filter(Boolean)
    .join(' · ') || 'Everyone is in';

/** "+12%" / "-3%" against the days before, or null when there is nothing to compare. */
export function changeWords(
  now: number | null,
  before: number | null,
  points = false,
): string | null {
  if (now === null || before === null) return null;
  if (points) {
    const p = now - before;
    return p === 0 ? null : `${p > 0 ? '+' : ''}${p} pts`;
  }
  if (before === 0) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? null : `${pct > 0 ? '+' : ''}${pct}%`;
}

interface Attention {
  words: (count: number, amount?: number) => string;
  icon: IconName;
  tone: Tone;
  /** The website's page about it. */
  page: string;
  /** The page's tab about it. */
  tab?: string;
}

const s = (count: number) => (count === 1 ? '' : 's');

export const ATTENTION: Record<AttentionKind, Attention> = {
  fees_late: {
    words: (n, a) =>
      `${n} ${n === 1 ? 'student has' : 'students have'} late fees · ${rupees(
        a ?? 0,
      )}`,
    icon: 'rupee',
    tone: 'red',
    page: 'Student fees',
  },
  cheques_pending: {
    words: (n, a) =>
      `${n} ${
        n === 1 ? 'cheque or demand draft is' : 'cheques or demand drafts are'
      } waiting to clear · ${rupees(a ?? 0)}`,
    icon: 'card',
    tone: 'amber',
    page: 'Student fees',
  },
  followups_due: {
    words: n =>
      `${n} admission ${
        n === 1 ? 'inquiry needs' : 'inquiries need'
      } a follow-up call`,
    icon: 'phone',
    tone: 'sky',
    page: 'Inquiries',
  },
  salary_pending: {
    words: (n, a) =>
      `${n} salary ${n === 1 ? 'slip is' : 'slips are'} not paid yet · ${rupees(
        a ?? 0,
      )}`,
    icon: 'rupee',
    tone: 'amber',
    page: 'Payroll',
  },
  teachers_absent: {
    words: n => `${n} teacher${s(n)} absent`,
    icon: 'userx',
    tone: 'red',
    page: 'Teacher attendance',
  },
  // A teacher with a login who made no mark by the end of school: not absent (2026-12-28, the owner).
  teachers_not_marked: {
    words: n => `${n} teacher${s(n)} not marked`,
    icon: 'clock',
    tone: 'amber',
    page: 'Teacher attendance',
  },
  attendance_pending: {
    words: n => `${n} class${n === 1 ? '' : 'es'} not marked`,
    icon: 'usercheck',
    tone: 'amber',
    page: 'Student attendance',
  },
  staff_leave_pending: {
    words: n => `${n} teacher or staff leave request${s(n)}`,
    icon: 'file',
    tone: 'amber',
    page: 'Leave',
    tab: 'teachers',
  },
  leave_pending: {
    words: n => `${n} student leave request${s(n)}`,
    icon: 'mail',
    tone: 'sky',
    page: 'Student leave',
    tab: 'students',
  },
  no_class_teacher: {
    words: n => `${n} without a class teacher`,
    icon: 'userplus',
    tone: 'violet',
    page: 'Classes',
  },
  full_sections: {
    words: n => `${n} full section${s(n)}`,
    icon: 'school',
    tone: 'blue',
    page: 'Classes',
  },
};

export const eventDays = (item: CalendarItem, short: (d: string) => string) =>
  item.startDate === item.endDate
    ? short(item.startDate)
    : `${short(item.startDate)} – ${short(item.endDate)}`;

/** A class the teacher holds or teaches (`GET /classroom/my-classes`). */
export interface MyClassLine {
  label: string;
  isClassTeacher: boolean;
  isMotherTeacher?: boolean;
}

/** "Class Teacher · 5A": the class or classes held, a section without the word Class; "" when none (2026-12-10). */
export function classPostLine(classes: readonly MyClassLine[]): string {
  const held = classes.filter(c => c.isClassTeacher);
  if (held.length === 0) {
    return '';
  }
  const post = held.every(c => c.isMotherTeacher)
    ? 'Mother Teacher'
    : 'Class Teacher';
  const names = held.map(c =>
    c.label.replace(/^Class (?=\d+\s*-?\s*[A-Za-z])/, ''),
  );
  return `${post} · ${names.join(', ')}`;
}
