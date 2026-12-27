/** Attendance of teachers and staff, QR, leave, pickup (the website's Attendance and leave menu). */
import { chatTime, clock12, initialsOf } from '@/core/utils/dates';
import { dayRange, dot, fullDay, plural, sentence } from '../format';
import { read } from '../http';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { PageDef, PRow } from '../types';
import type { Tone } from '@/core/theme/theme';
import { classLabel } from '@/features/students/model';
import { useSession } from '@/core/session/sessionStore';
import { canOnSchool } from '@/core/utils/permissions';
import {
  askLeaveAnswer,
  askSubstitutes,
  canArrange,
  type ArrangementDay,
} from '@/features/attendance/arrangeAsks';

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
    leftReason?: string | null;
    lateByMinutes: number | null;
    note?: string | null;
  }[];
}

const STATUS: Record<string, [string, Tone]> = {
  present: ['Present', 'green'],
  late: ['Present · Late', 'amber'],
  half_day: ['Half day', 'violet'],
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

/** Several days: how many of each, and the days that were not "present" in the opened row. */
function periodRow(r: SheetRow): PRow {
  const of = (...status: string[]) =>
    r.records.filter(x => status.includes(x.status));
  const came = of('present', 'late', 'half_day').length;
  const counted = came + of('absent', 'leave', 'pending').length;
  return {
    id: r.id,
    title: r.name,
    lead: initialsOf(r.name),
    sub: dot(
      `Came ${came} of ${counted}`,
      of('late').length ? `${of('late').length} late` : '',
      of('half_day').length ? `${of('half_day').length} half day` : '',
      of('absent').length ? `${of('absent').length} absent` : '',
      of('leave').length ? `${of('leave').length} leave` : '',
    ),
    tag: counted ? `${Math.round((came / counted) * 100)}%` : '-',
    tone: !counted ? 'grey' : came / counted >= 0.75 ? 'green' : 'red',
    details: r.records
      .filter(x => x.checkedInTime || ['absent', 'leave'].includes(x.status))
      .map(x => [
        fullDay(x.date),
        dot(
          STATUS[x.status]?.[0],
          x.checkedInTime ? `In ${clock12(x.checkedInTime)}` : '',
          x.checkedOutTime ? `Out ${clock12(x.checkedOutTime)}` : '',
        ),
      ]),
  };
}

function sheetRows(rows: SheetRow[], oneDay: boolean): PRow[] {
  if (!oneDay) {
    return rows.map(periodRow);
  }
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
      details: [
        ...(rec?.leftReason ? [['Left early', rec.leftReason]] : []),
        ...(rec?.note ? [['Note', rec.note]] : []),
      ] as [string, string][],
    };
  });
}

interface Sheet {
  days: { holiday: string | null; working: boolean }[];
}

const sheetNote = (s: Sheet) =>
  s.days.length > 1
    ? undefined
    : s.days[0]?.holiday
    ? `Holiday: ${s.days[0].holiday}`
    : s.days[0] && !s.days[0].working
    ? 'No school on this day.'
    : undefined;

/** The half days have a box only when there are some. */
const halfStat = (value: number | undefined) =>
  value ? [{ value, label: 'Half day', tone: 'violet' as const }] : [];

export const teacherAttendance: PageDef = {
  title: 'Teacher attendance',
  area: 'attendance',
  range: { start: 'day', noFuture: true },
  search: 'Search teachers',
  async load({ from, to }) {
    const s = await read<
      Sheet & {
        teachers: SheetRow[];
        summary: {
          teachers: number;
          present: number;
          late: number;
          half_day?: number;
          absent: number;
        };
      }
    >('/attendance/teachers', { from, to });
    return {
      note: sheetNote(s),
      stats: [
        {
          value:
            s.summary.present + s.summary.late + (s.summary.half_day ?? 0),
          label: 'Came',
          tone: 'green',
        },
        { value: s.summary.late, label: 'Late', tone: 'amber' },
        ...halfStat(s.summary.half_day),
        { value: s.summary.absent, label: 'Absent', tone: 'red' },
        { value: s.summary.teachers, label: 'Teachers', tone: 'blue' },
      ],
      sections: [
        { rows: sheetRows(s.teachers, from === to), empty: 'No teachers.' },
      ],
    };
  },
};

export const staffAttendance: PageDef = {
  title: 'Staff attendance',
  area: 'attendance',
  range: { start: 'day', noFuture: true },
  search: 'Search staff',
  async load({ from, to }) {
    const s = await read<
      Sheet & {
        staff: SheetRow[];
        summary: {
          staff: number;
          present: number;
          late: number;
          half_day?: number;
          absent: number;
          leave: number;
        };
      }
    >('/attendance/staff', { from, to });
    return {
      note: sheetNote(s),
      stats: [
        {
          value:
            s.summary.present + s.summary.late + (s.summary.half_day ?? 0),
          label: 'Came',
          tone: 'green',
        },
        { value: s.summary.late, label: 'Late', tone: 'amber' },
        ...halfStat(s.summary.half_day),
        { value: s.summary.absent, label: 'Absent', tone: 'red' },
        { value: s.summary.staff, label: 'Staff', tone: 'blue' },
      ],
      sections: [{ rows: sheetRows(s.staff, from === to), empty: 'No staff.' }],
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

/** The arrangements are timetable.edit, the leave applications staffleaves.view: the desk may have one and not the other (the website's two tabs). */
const may = (...keys: string[]) => {
  const { user } = useSession.getState();
  return !!user && canOnSchool(user, ...keys);
};

export const arrangements: PageDef = {
  title: 'Leave & arrangements',
  area: 'attendance',
  day: { future: true },
  get tabs() {
    return may('staffleaves.view')
      ? [
          { key: 'pending', label: 'Waiting' },
          { key: 'all', label: 'All leave' },
        ]
      : undefined;
  },
  search: 'Search by name',
  async load({ date, tab }) {
    const [arr, leaves] = await Promise.all([
      may('timetable.edit')
        ? read<ArrangementDay>('/timetable/arrangements', { date })
        : null,
      may('staffleaves.view')
        ? read<{ items: StaffLeave[]; waiting: number }>('/attendance/leaves', {
            status: tab || 'pending',
          })
        : null,
    ]);
    const lessons = arr?.away.flatMap(a => a.lessons) ?? [];
    return {
      note: arr?.holiday ? `Holiday: ${arr.holiday}` : undefined,
      stats: [
        ...(arr
          ? [
              {
                value: arr.away.length,
                label: 'Teachers away',
                tone: 'amber' as Tone,
              },
              {
                value: `${lessons.filter(l => l.substitute).length} / ${
                  lessons.length
                }`,
                label: 'Periods arranged',
                tone: 'green' as Tone,
              },
            ]
          : []),
        ...(leaves
          ? [
              {
                value: leaves.waiting,
                label: 'Leave waiting',
                tone: 'violet' as Tone,
              },
            ]
          : []),
      ],
      sections: [
        ...(arr
          ? [
              {
                title: 'Teachers away this day',
                empty: 'Nobody is away.',
                rows: arr.away.map(a => ({
                  id: a.teacher.id,
                  title: a.teacher.name,
                  lead: initialsOf(a.teacher.name),
                  sub: plural(a.lessons.length, 'lesson'),
                  tag: AWAY_WORD[a.status] ?? a.status,
                  tone: (a.status === 'arrived' ? 'green' : 'amber') as Tone,
                  actions: canArrange(arr, a)
                    ? [
                        {
                          label: 'Put in teachers',
                          icon: 'swap' as const,
                          needs: ['timetable.edit'],
                          ask: () => askSubstitutes(arr, a),
                        },
                      ]
                    : undefined,
                  details: a.lessons.map(
                    l =>
                      [
                        `P${l.period} ${clock12(l.start)} · ${l.label}`,
                        dot(
                          l.subjectName,
                          l.substitute
                            ? `by ${l.substitute.name}`
                            : 'no substitute',
                        ),
                      ] as [string, string],
                  ),
                })),
              },
            ]
          : []),
        ...(leaves
          ? [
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
                  actions:
                    l.status === 'pending'
                      ? (['approved', 'declined'] as const).map(answer => ({
                          label: answer === 'approved' ? 'Approve' : 'Decline',
                          icon: (answer === 'approved' ? 'check' : 'close') as
                            | 'check'
                            | 'close',
                          needs: ['staffleaves.decide'],
                          ask: () => askLeaveAnswer(l, answer),
                        }))
                      : undefined,
                  details: [
                    ['Reason', l.reason],
                    ['Answer', l.note ?? ''],
                    ['Decided by', l.decidedBy?.name ?? ''],
                  ].filter(([, v]) => v) as [string, string][],
                })),
              },
            ]
          : []),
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
    /** One of the child's own parents came (2026-12-27). */
    byParent?: boolean;
    hasPhoto?: boolean;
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
            // The photo of the person who came (2026-12-27), when one was taken: it opens large.
            photo: i.hasPhoto
              ? `${ApiEndpoints.baseUrl}/student-pickup/register/${i.id}/photo`
              : null,
            photoAuthed: true,
            photoName: `${i.pickedUpByName} (${i.relation})`,
            sub: dot(
              classLabel(i.className, i.sectionName, i.sectionCount),
              `${i.pickedUpByName} (${i.relation}${i.byParent ? ', parent' : ''})`,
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
