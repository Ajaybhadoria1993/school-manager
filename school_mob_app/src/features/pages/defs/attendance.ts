/** Attendance of teachers and staff, QR, leave, pickup (the website's Attendance and leave menu). */
import { chatTime, clock12, initialsOf } from '@/core/utils/dates';
import { dayRange, dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import type { PageDef, PRow } from '../types';
import type { Tone } from '@/core/theme/theme';
import { classLabel } from '@/features/students/model';

interface SheetRow {
  id: string;
  name: string;
  employeeCode: string | null;
  designation: string | null;
  department?: { label: string };
  records: {
    date: string;
    status: string;
    checkedInTime: string | null;
    checkedOutTime?: string | null;
    lateByMinutes: number | null;
    note?: string | null;
  }[];
}

const STATUS: Record<string, [string, Tone]> = {
  present: ['Present', 'green'],
  late: ['Late', 'amber'],
  absent: ['Absent', 'red'],
  leave: ['Leave', 'violet'],
  off: ['Off', 'grey'],
  holiday: ['Holiday', 'grey'],
  no_login: ['No login', 'grey'],
  pending: ['Not marked', 'amber'],
  upcoming: ['Not yet', 'grey'],
  before: ['Not joined', 'grey'],
  added_late: ['Added late', 'grey'],
};

function sheetRows(rows: SheetRow[]): PRow[] {
  return rows.map(r => {
    const rec = r.records[0];
    const [word, tone] = STATUS[rec?.status ?? 'pending'] ?? ['', 'grey'];
    return {
      id: r.id,
      title: r.name,
      lead: initialsOf(r.name),
      sub: dot(
        r.department?.label ?? r.designation,
        rec?.checkedInTime ? `In ${clock12(rec.checkedInTime)}` : '',
        rec?.checkedOutTime ? `Out ${clock12(rec.checkedOutTime)}` : '',
        rec?.lateByMinutes ? `${rec.lateByMinutes} min late` : '',
      ),
      tag: word,
      tone,
      details: rec?.note ? [['Note', rec.note]] : [],
    };
  });
}

interface Sheet {
  days: { holiday: string | null; working: boolean }[];
}

const sheetNote = (s: Sheet) =>
  s.days[0]?.holiday
    ? `Holiday: ${s.days[0].holiday}`
    : s.days[0] && !s.days[0].working
    ? 'No school on this day.'
    : undefined;

export const teacherAttendance: PageDef = {
  title: 'Teacher attendance',
  area: 'attendance',
  day: {},
  search: 'Search teachers',
  async load({ date }) {
    const s = await read<
      Sheet & {
        teachers: SheetRow[];
        summary: {
          teachers: number;
          present: number;
          late: number;
          absent: number;
        };
      }
    >('/attendance/teachers', { from: date, to: date });
    return {
      note: sheetNote(s),
      stats: [
        {
          value: s.summary.present + s.summary.late,
          label: 'Came',
          tone: 'green',
        },
        { value: s.summary.late, label: 'Late', tone: 'amber' },
        { value: s.summary.absent, label: 'Absent', tone: 'red' },
        { value: s.summary.teachers, label: 'Teachers', tone: 'blue' },
      ],
      sections: [{ rows: sheetRows(s.teachers), empty: 'No teachers.' }],
    };
  },
};

export const staffAttendance: PageDef = {
  title: 'Staff attendance',
  area: 'attendance',
  day: {},
  search: 'Search staff',
  async load({ date }) {
    const s = await read<
      Sheet & {
        staff: SheetRow[];
        summary: {
          staff: number;
          present: number;
          late: number;
          absent: number;
          leave: number;
        };
      }
    >('/attendance/staff', { from: date, to: date });
    return {
      note: sheetNote(s),
      stats: [
        {
          value: s.summary.present + s.summary.late,
          label: 'Came',
          tone: 'green',
        },
        { value: s.summary.late, label: 'Late', tone: 'amber' },
        { value: s.summary.absent, label: 'Absent', tone: 'red' },
        { value: s.summary.staff, label: 'Staff', tone: 'blue' },
      ],
      sections: [{ rows: sheetRows(s.staff), empty: 'No staff.' }],
    };
  },
};

export const qr: PageDef = {
  title: 'QR attendance',
  area: 'attendance',
  async load() {
    const q = await read<{
      schoolName: string;
      branchName: string | null;
      code: string | null;
      createdAt: string | null;
    }>('/attendance/qr');
    return {
      note: q.code
        ? 'Teachers and staff scan the school QR once to come in and once to leave. Print it from the website.'
        : 'The school has not made its QR code yet. Make it from the website.',
      sections: [
        {
          rows: [
            {
              id: 'qr',
              title: q.branchName
                ? `${q.schoolName} · ${q.branchName}`
                : q.schoolName,
              sub: q.code
                ? `Made on ${fullDay(q.createdAt)}`
                : 'No QR code yet',
              tag: q.code ? 'Ready' : 'Not made',
              tone: q.code ? 'green' : 'amber',
              details: q.code ? [['Code', q.code]] : [],
            },
          ],
        },
      ],
    };
  },
};

interface StaffLeave {
  id: string;
  name: string;
  roleLabel: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  note: string | null;
  decidedBy: { name: string } | null;
}

interface Arrangement {
  holiday: string | null;
  away: {
    teacher: { id: string; name: string };
    status: string;
    lessons: {
      label: string;
      period: number;
      start: string;
      subjectName: string;
      substitute: { name: string } | null;
    }[];
  }[];
}

const LEAVE_TONE: Record<StaffLeave['status'], Tone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
  cancelled: 'grey',
};

const AWAY_WORD: Record<string, string> = {
  absent: 'Absent',
  leave: 'On leave',
  not_in: 'Not in yet',
  arrived: 'Arrived',
};

export const arrangements: PageDef = {
  title: 'Leave & arrangements',
  area: 'attendance',
  day: { future: true },
  tabs: [
    { key: 'pending', label: 'Waiting' },
    { key: 'all', label: 'All leave' },
  ],
  search: 'Search by name',
  async load({ date, tab }) {
    const [arr, leaves] = await Promise.all([
      read<Arrangement>('/timetable/arrangements', { date }),
      read<{ items: StaffLeave[]; waiting: number }>('/attendance/leaves', {
        status: tab,
      }),
    ]);
    return {
      note: arr.holiday ? `Holiday: ${arr.holiday}` : undefined,
      stats: [
        { value: arr.away.length, label: 'Teachers away', tone: 'amber' },
        { value: leaves.waiting, label: 'Leave waiting', tone: 'violet' },
      ],
      sections: [
        {
          title: 'Teachers away this day',
          empty: 'Nobody is away.',
          rows: arr.away.map(a => ({
            id: a.teacher.id,
            title: a.teacher.name,
            lead: initialsOf(a.teacher.name),
            sub: plural(a.lessons.length, 'lesson'),
            tag: AWAY_WORD[a.status] ?? a.status,
            tone: a.status === 'arrived' ? 'green' : 'amber',
            details: a.lessons.map(
              l =>
                [
                  `P${l.period} ${clock12(l.start)} · ${l.label}`,
                  dot(
                    l.subjectName,
                    l.substitute ? `by ${l.substitute.name}` : 'no substitute',
                  ),
                ] as [string, string],
            ),
          })),
        },
        {
          title: 'Leave applications',
          empty:
            tab === 'pending'
              ? 'No leave is waiting.'
              : 'No leave applications.',
          rows: leaves.items.map(l => ({
            id: l.id,
            title: l.name,
            lead: initialsOf(l.name),
            sub: dot(
              l.roleLabel,
              dayRange(l.fromDate, l.toDate),
              plural(l.days, 'day'),
            ),
            tag: sentence(l.status),
            tone: LEAVE_TONE[l.status],
            details: [
              ['Reason', l.reason],
              ['Answer', l.note ?? ''],
              ['Decided by', l.decidedBy?.name ?? ''],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
      ],
    };
  },
};

interface StudentLeave {
  id: string;
  student: { name: string; admissionNumber: string };
  label: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  appliedBy: string;
  status: 'pending' | 'approved' | 'declined' | 'cancelled';
  note: string | null;
  /** The signed-in person is this class's class teacher, or runs the school. */
  canDecide?: boolean;
}

export const studentLeave: PageDef = {
  title: 'Student leave',
  area: 'classroom',
  tabs: [
    { key: 'pending', label: 'Waiting' },
    { key: 'all', label: 'All' },
  ],
  search: 'Search students',
  async load({ tab }) {
    const { items } = await read<{ items: StudentLeave[] }>(
      '/classroom/leaves',
      {
        status: tab,
      },
    );
    return {
      sections: [
        {
          empty:
            tab === 'pending'
              ? 'No leave is waiting.'
              : 'No leave applications.',
          rows: items.map(l => ({
            id: l.id,
            title: l.student.name,
            lead: initialsOf(l.student.name),
            sub: dot(
              l.label,
              dayRange(l.fromDate, l.toDate),
              plural(l.days, 'day'),
            ),
            tag: sentence(l.status),
            tone: LEAVE_TONE[l.status],
            decide:
              l.status === 'pending' && l.canDecide ? { id: l.id } : undefined,
            details: [
              ['Reason', l.reason],
              ['Applied by', l.appliedBy],
              ['Answer', l.note ?? ''],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
      ],
    };
  },
};

interface PickupPage {
  items: {
    id: string;
    studentName: string;
    admissionNumber: string;
    className: string;
    sectionName: string | null;
    sectionCount: number;
    pickedUpByName: string;
    relation: string;
    mobile: string | null;
    note: string | null;
    releasedByName: string;
    releasedAt: string;
  }[];
  total: number;
  totalPages: number;
}

export const pickup: PageDef = {
  title: 'Student pickup',
  area: 'students',
  day: {},
  search: 'Search students',
  async load({ date, page }) {
    const p = await read<PickupPage>('/student-pickup/register', {
      date,
      page,
      limit: 50,
    });
    return {
      stats: [{ value: p.total, label: 'Picked up', tone: 'green' }],
      hasMore: page < p.totalPages,
      sections: [
        {
          empty: 'Nobody was picked up this day.',
          rows: p.items.map(i => ({
            id: i.id,
            title: i.studentName,
            lead: initialsOf(i.studentName),
            sub: dot(
              classLabel(i.className, i.sectionName, i.sectionCount),
              `${i.pickedUpByName} (${i.relation})`,
            ),
            tag: chatTime(i.releasedAt),
            tone: 'green',
            details: [
              ['Admission no.', i.admissionNumber],
              ['Mobile', i.mobile ?? ''],
              ['Note', i.note ?? ''],
              ['Released by', i.releasedByName],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
      ],
    };
  },
};
