/** A teacher's classes, as `/classroom/my-class` and `/classroom/attendance` send them. */
import type { LeavePeriodOfClass } from '@/features/timetable/classModel';
import { addDays, clock12 } from '@/core/utils/dates';
import type {
  Given,
  LeaveInfo,
  Mark,
  MarkCounts,
} from '@/features/attendance/model';

export type ClassPost = 'class_teacher' | 'mother_teacher' | 'helper_teacher';

export interface MyClassRef {
  classId: string;
  sectionId: string | null;
  label: string;
  post: ClassPost | null;
  subjects: string[];
}

/** `GET /classroom/my-class/teachers-attendance`: the teachers of a class I hold a post in, and whether they came on a day. */
export type TeacherStatus =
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

export interface ClassTeacherDay {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  teachers: {
    teacherId: string;
    name: string;
    subjects: string[];
    post: ClassPost | null;
    status: TeacherStatus;
    checkedInTime: string | null;
    lateByMinutes: number | null;
  }[];
}

export const POST_WORDS: Record<ClassPost, string> = {
  class_teacher: 'Class teacher',
  mother_teacher: 'Mother teacher',
  helper_teacher: 'Helper teacher',
};

/** The words and colour of a teacher's day, as the website says them. */
export const TEACHER_STATUS: Record<
  TeacherStatus,
  { label: string; tone: 'green' | 'amber' | 'red' | 'sky' | 'violet' | 'grey' }
> = {
  present: { label: 'Present', tone: 'green' },
  late: { label: 'Present · Late', tone: 'amber' },
  half_day: { label: 'Half day', tone: 'violet' },
  absent: { label: 'Absent', tone: 'red' },
  leave: { label: 'Leave', tone: 'sky' },
  off: { label: 'Off', tone: 'grey' },
  holiday: { label: 'Holiday', tone: 'sky' },
  no_login: { label: 'No login', tone: 'grey' },
  pending: { label: 'Not yet', tone: 'grey' },
  upcoming: { label: 'Coming', tone: 'grey' },
  before: { label: 'Not counted', tone: 'grey' },
  added_late: { label: 'Added after school hours', tone: 'grey' },
};

/** The line under a teacher: the post, the subjects, and when they came. */
export const teacherLine = (t: ClassTeacherDay['teachers'][number]): string =>
  [
    t.post ? POST_WORDS[t.post] : null,
    t.subjects.length ? t.subjects.join(', ') : null,
    t.checkedInTime ? `Came ${clock12(t.checkedInTime)}` : null,
    t.lateByMinutes ? `${t.lateByMinutes} min late` : null,
  ]
    .filter(Boolean)
    .join(' · ');

export interface RosterStudent {
  id: string;
  name: string;
  /** The child's photo (`data:image/...`), or null (2026-12-27). */
  photo?: string | null;
  admissionNumber: string;
  place: { rollNumber: number | null } | null;
  /** Only a teacher who holds a post in the class gets the phone. */
  primaryGuardian: {
    name: string;
    relation: string;
    mobile: string | null;
  } | null;
}

export interface MyClassRoster extends MyClassRef {
  /** My post there takes its attendance. */
  takesAttendance?: boolean;
  classTeacher: { id: string; name: string } | null;
  helper: { id: string; name: string } | null;
  motherWay?: boolean;
  students: RosterStudent[];
}

export interface MyClassData {
  classes: MyClassRef[];
  open: MyClassRoster | null;
  /** The classes whose attendance I was handed for today (held by me or not). */
  given?: { classId: string; sectionId: string | null; label: string }[];
}

export interface SheetStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  position?: number;
  /** `null` on a day nobody took, when only looking. */
  status: Mark | null;
  reason?: string | null;
  /** A half day: how many periods the child was there. */
  periods?: number | null;
  unmarked?: true;
  /** A child on leave: the days and why. */
  leave?: LeaveInfo;
}

/** The day of one class: to take (`/classroom/attendance`) or only to look at (`/classroom/my-class/attendance`). */
export interface ClassDay {
  classId: string;
  sectionId: string | null;
  label: string;
  date: string;
  holiday: { title: string } | null;
  closed?: boolean;
  saved: boolean;
  counts: MarkCounts;
  total?: number;
  /** The caller may write a leave down for a child of this class (the class teacher, the school). */
  canRecordLeave?: true;
  /** I may hand this day to another teacher: whom it is with now. */
  handOver?: { given: Given | null };
  classTeacher?: { id: string; name: string } | null;
  motherWay?: boolean;
  students: SheetStudent[];
}

export interface Marks {
  [studentId: string]: Mark;
}

export const unitKey = (c: Pick<MyClassRef, 'classId' | 'sectionId'>) =>
  `${c.classId}:${c.sectionId ?? ''}`;

export const unitParams = (c: Pick<MyClassRef, 'classId' | 'sectionId'>) => ({
  classId: c.classId,
  sectionId: c.sectionId ?? 'none',
});

/** The reasons the website offers; a reason goes only with an absence, a late coming or a half day. */
export const REASONS: Record<
  'absent' | 'late' | 'half_day',
  readonly string[]
> = {
  absent: [
    'Sick / fever',
    'Family function',
    'Out of town',
    'Family emergency',
  ],
  late: ['School bus late', 'Traffic', 'Woke up late', 'Doctor visit'],
  half_day: [
    'Went home sick',
    'Family work',
    'Doctor visit',
    'Left after lunch',
  ],
};

/** A half day says how long the child was there: 1 to this many periods. */
export const MAX_PERIODS = 12;

/** Why a child will not come, the usual words (the website offers the same). */
export const LEAVE_REASONS = [
  'Sick / fever',
  'Family function',
  'Out of town',
  'Family emergency',
  'Medical appointment',
] as const;

/** What is sent when the day is saved: every child once. */
export function marksToSend(
  students: SheetStudent[],
  marks: Marks,
  reasons: Record<string, string>,
  periods: Record<string, number> = {},
) {
  return students.map(s => {
    const status = marks[s.id] ?? s.status ?? 'present';
    const reason = (reasons[s.id] ?? s.reason ?? '').trim();
    const there = periods[s.id] ?? s.periods;
    return {
      studentId: s.id,
      status,
      ...(status === 'half_day' && there ? { periods: there } : {}),
      ...((status === 'absent' ||
        status === 'late' ||
        status === 'half_day') &&
      reason
        ? { reason }
        : {}),
    };
  });
}

// ---- The class's week and the teachers who are away ----------------------------------------------------------------------------------

export interface WeekSlot {
  kind: 'period' | 'lunch' | 'break';
  label: string;
  start: string;
  end: string;
  period: number | null;
}

/** `GET /timetable/my-class`: a class I hold a post in. `week` and `today` are null until the school publishes the timetable. */
export interface ClassWeek {
  classId: string;
  sectionId: string | null;
  label: string;
  week: {
    days: { day: number; name: string; slots: WeekSlot[] }[];
    cells: {
      day: number;
      period: number;
      lessons: {
        subjectId: string;
        teacherId: string | null;
        room: string | null;
      }[];
    }[];
    allotments: {
      subjectId: string;
      subjectName: string;
      teacherId: string | null;
    }[];
    teachers: { id: string; name: string }[];
  } | null;
  subjects: {
    subjectId: string;
    name: string;
    teacherName: string | null;
    periods: number;
    days: number[];
  }[];
  today: {
    date: string;
    day: number;
    off: string | null;
    special: string | null;
    lessons: {
      period: number;
      subjectName: string;
      teacherName: string | null;
      substitute?: { name: string; until: string | null };
    }[];
  } | null;
  /** The week asked for, Monday to Sunday. */
  weekFrom: string;
  weekTo: string;
  /** The days of that week with no classes: a holiday, or a special day that keeps the class at home. */
  offDays: { date: string; day: number; title: string }[];
  /** The periods of that week whose teacher is on leave (2026-12-31); missing from an older server. */
  leaves?: LeavePeriodOfClass[];
  examDays: {
    date: string;
    day: number;
    replacesLessons: boolean;
    exams: { name: string; typeLabel: string; full: boolean }[];
    papers: {
      subject: { name: string };
      startTime: string;
      endTime: string;
    }[];
  }[];
}

/** One row of a day of the week: a period with what is taught, or a lunch or a break. */
export interface WeekRow {
  key: string;
  label: string;
  start: string;
  end: string;
  kind: WeekSlot['kind'];
  lessons: { subject: string; teacher: string | null; room: string | null }[];
  /** Today only: who takes it because the teacher is away. */
  substitute: string | null;
  /** Its teacher is on leave that date. */
  leave?: LeavePeriodOfClass;
}

/** The rows of one weekday of the class: every period and break of that day, the arrival time left out. */
export function weekRows(c: ClassWeek, day: number): WeekRow[] {
  const week = c.week;
  const d = week?.days.find(x => x.day === day);
  if (!week || !d) {
    return [];
  }
  const subject = new Map(week.allotments.map(a => [a.subjectId, a]));
  const teacher = new Map(week.teachers.map(t => [t.id, t.name]));
  const today = c.today?.day === day ? c.today : null;
  return d.slots
    .filter(s => !(s.kind === 'break' && s.label === 'Arrival'))
    .map((s, i) => {
      const cell =
        s.period === null
          ? undefined
          : week.cells.find(x => x.day === day && x.period === s.period);
      const swapped = today?.lessons.find(
        l => l.period === s.period,
      )?.substitute;
      return {
        key: `${day}-${s.period ?? 'b'}-${i}`,
        label: s.kind === 'period' ? `Period ${s.period}` : s.label,
        start: s.start,
        end: s.end,
        kind: s.kind,
        lessons: (cell?.lessons ?? []).map(l => ({
          subject: subject.get(l.subjectId)?.subjectName ?? 'A subject',
          teacher:
            teacher.get(
              l.teacherId ?? subject.get(l.subjectId)?.teacherId ?? '',
            ) ?? null,
          room: l.room,
        })),
        substitute: swapped ? swapped.name : null,
        leave: c.leaves?.find(
          l => l.date === addDays(c.weekFrom, day - 1) && l.period === s.period,
        ),
      };
    });
}

/** `GET /classroom/my-class/teachers-away`: a teacher of the class who is not here today, or has leave ahead. Never the reason. */
export interface AwayTeacher {
  teacherId: string;
  name: string;
  subjects: string[];
  today: {
    status: 'absent' | 'leave' | 'not_in';
    periods: {
      period: number;
      start: string;
      end: string;
      subjectName: string;
      substitute: string | null;
    }[];
  } | null;
  leaves: {
    fromDate: string;
    toDate: string;
    status: 'pending' | 'approved';
  }[];
}

export interface AwayClass {
  classId: string;
  sectionId: string | null;
  label: string;
  teachers: AwayTeacher[];
}

export const AWAY_TODAY = {
  absent: 'Absent today',
  leave: 'On leave today',
  not_in: 'Not in yet',
} as const;
