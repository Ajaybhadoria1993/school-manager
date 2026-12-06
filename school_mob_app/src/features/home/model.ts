/** Shapes of the answers the home pages read (mirrors FrontEnd-React/src/types). */
import type { Tone } from '@/core/theme/theme';
import { clock12, toMinutes } from '@/core/utils/dates';
import type { IconName } from '@/shared/ui/Icon';

export type DayStatus =
  | 'present'
  | 'late'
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
  lateByMinutes: number | null;
  school: { start: string | null; end: string | null };
  canCheckIn: boolean;
  why: string | null;
  alreadyMarked?: boolean;
}

const DAY_LOOK: Record<DayStatus, { label: string; tone: Tone }> = {
  present: { label: 'Present', tone: 'green' },
  late: { label: 'Late', tone: 'amber' },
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

export interface CalendarItem {
  id?: string;
  title: string;
  kind: string;
  startDate: string;
  endDate: string;
}

export type AttentionKind =
  | 'teachers_absent'
  | 'attendance_pending'
  | 'staff_leave_pending'
  | 'leave_pending'
  | 'no_class_teacher'
  | 'full_sections';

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
      absent: number;
      leave: number;
      percent: number | null;
      classesTaken: number;
      classesTotal: number;
    };
    teachers: { total: number; present: number; late: number; absent: number };
  };
  attention: { kind: AttentionKind; count: number }[];
  upcoming: CalendarItem[];
}

interface Attention {
  words: (count: number) => string;
  icon: IconName;
  tone: Tone;
  /** The website's page about it. */
  page: string;
}

const s = (count: number) => (count === 1 ? '' : 's');

export const ATTENTION: Record<AttentionKind, Attention> = {
  teachers_absent: {
    words: n => `${n} teacher${s(n)} absent`,
    icon: 'userx',
    tone: 'red',
    page: 'Teacher attendance',
  },
  attendance_pending: {
    words: n => `${n} class${n === 1 ? '' : 'es'} not marked`,
    icon: 'usercheck',
    tone: 'amber',
    page: 'Student attendance',
  },
  staff_leave_pending: {
    words: n => `${n} staff leave request${s(n)}`,
    icon: 'file',
    tone: 'amber',
    page: 'Leave & arrangements',
  },
  leave_pending: {
    words: n => `${n} student leave request${s(n)}`,
    icon: 'mail',
    tone: 'sky',
    page: 'Student leave',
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
