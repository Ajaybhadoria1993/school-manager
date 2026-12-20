/** A school server in memory: the answers the parent app reads. No test reaches a real server. */
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { api, authedApi, refreshApi } from '@/core/network/apiClient';
import { todayInIndia } from '@/core/utils/dates';

export const asked: { url: string; data?: unknown }[] = [];
const today = todayInIndia();

export const session = {
  chooseSchool: false,
  user: {
    id: 'p1',
    name: 'Ravi Verma',
    role: 'parent',
    tenantId: 's1',
    permissions: [
      'calendar.view',
      'child.attendance',
      'child.timetable',
      'child.exams',
      'child.diary',
      'child.leave',
      'child.transport',
      'child.documents',
      'child.fees',
    ],
  },
  tenant: { id: 's1', name: 'Sunrise Public School' },
  accessToken: 'access',
  refreshToken: 'refresh',
};

const child = {
  id: 'c1',
  name: 'Asha Verma',
  admissionNumber: 'A-1',
  gender: 'Female',
  dateOfBirth: '2018-05-14',
  place: {
    className: 'Class 1',
    sectionName: null,
    rollNumber: 7,
    label: 'Class 1',
  },
};
const tally = {
  present: 1,
  absent: 0,
  late: 0,
  half_day: 0,
  leave: 0,
  days: 1,
  percent: 92,
};
const school = {
  name: 'Sunrise Public School',
  address: 'MG Road',
  phone: null,
};
const paper = {
  id: 'pa1',
  subject: { id: 'sub1', name: 'English' },
  date: '2099-03-01',
  startTime: '09:00',
  endTime: '12:00',
  reportTime: '08:30',
  topic: null,
  chapters: 'Chapters 1 to 4',
  maxMarks: 80,
  result: { marks: 60, absent: false, percent: 75 },
};

export const ANSWERS: Record<string, unknown> = {
  '/auth/me': { user: session.user, tenant: session.tenant },
  '/parent/schools': [
    {
      tenantId: 's1',
      name: 'Sunrise Public School',
      branch: null,
      medium: null,
      address: 'MG Road',
      children: ['Asha Verma'],
      current: true,
    },
  ],
  '/notifications/devices': { registered: true },
  '/notifications/devices/remove': { removed: true },
  '/notifications': {
    items: [
      {
        id: 'n1',
        kind: 'fees.due',
        title: 'Fees are due',
        body: null,
        childId: 'c1',
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
    unread: 1,
    hasMore: false,
  },
  '/classroom/calendar': {
    items: [
      {
        id: 'h1',
        title: 'Founders Day',
        kind: 'holiday',
        startDate: today,
        endDate: today,
        note: null,
      },
    ],
  },
  '/parent/children': {
    parent: { name: 'Ravi Verma', school: 'Sunrise Public School' },
    items: [child],
  },
  '/parent/children/c1': {
    ...child,
    admissionDate: '2024-04-01',
    bloodGroup: 'B+',
    category: null,
    classTeacher: { name: 'Meena Sharma' },
    address: { line1: '12 MG Road', city: 'Bhopal' },
    guardians: [
      {
        name: 'Ravi Verma',
        relation: 'Father',
        isPrimary: true,
        mobile: '9000000001',
      },
    ],
  },
  '/parent/children/c1/attendance': {
    month: today.slice(0, 7),
    days: [{ date: today, status: 'present' }],
    monthTally: tally,
    year: tally,
  },
  '/parent/children/c1/diary': {
    date: today,
    entries: [
      {
        subjectName: 'Maths',
        chapter: { number: 2, name: 'Shapes', done: false },
        taught: 'Circles and squares',
        homework: 'Page 14',
        writtenBy: 'Meena Sharma',
        files: [],
      },
    ],
  },
  '/parent/children/c1/timetable': {
    label: 'Class 1',
    days: [
      {
        day: 1,
        name: 'Monday',
        slots: [
          {
            kind: 'period',
            label: 'Period 1',
            start: '09:00',
            end: '09:40',
            period: 1,
          },
          {
            kind: 'break',
            label: 'Lunch',
            start: '09:40',
            end: '10:00',
            period: null,
          },
        ],
      },
    ],
    cells: [
      {
        day: 1,
        period: 1,
        lessons: [{ subjectId: 'sub1', teacherId: null, room: null }],
      },
    ],
    allotments: [
      { subjectId: 'sub1', subjectName: 'English', teacherId: 't1' },
    ],
    teachers: [{ id: 't1', name: 'Meena Sharma' }],
  },
  '/parent/children/c1/special-days': { items: [] },
  '/parent/children/c1/tests': {
    upcoming: [
      {
        id: 't2',
        subjectName: 'Hindi',
        date: '2099-01-10',
        topic: 'Poem',
        maxMarks: 20,
      },
    ],
    results: [
      {
        id: 't1',
        subjectName: 'Maths',
        date: '2026-08-01',
        topic: 'Tables',
        maxMarks: 20,
        marks: 18,
        absent: false,
        percent: 90,
      },
    ],
    average: 90,
  },
  '/parent/children/c1/exams': {
    items: [
      {
        id: 'e1',
        name: 'Half Yearly',
        startDate: '2099-03-01',
        endDate: '2099-03-10',
        papers: [paper],
        summary: { marks: 60, outOf: 80, percent: 75, papers: 1 },
        seat: { rollNumber: 7, room: '12' },
      },
    ],
  },
  '/parent/children/c1/bus': {
    assigned: true,
    route: {
      name: 'Route 1',
      from: 'Arera Colony',
      to: 'School',
      morningStart: '07:00',
      afternoonStart: '14:00',
      stops: [
        { name: 'Arera Colony', pickupTime: '07:05', dropTime: '14:40' },
        { name: 'MG Road', pickupTime: '07:15', dropTime: '14:30' },
        { name: 'School gate', pickupTime: '07:40', dropTime: null },
      ],
    },
    stop: { name: 'MG Road', pickupTime: '07:15', dropTime: '14:30' },
    vehicle: { number: 'Bus 3', registrationNumber: 'MP04 AB 1234' },
    driver: { name: 'Ramesh', mobile: '9111111111' },
    attendant: null,
    tracking: {
      enabled: true,
      live: { lat: 23.25, lng: 77.41, speedKmph: 30, ageSeconds: 5 },
      lastSeenSeconds: 5,
      paused: null,
    },
  },
  '/parent/children/c1/fees': {
    year: { id: 'y1', name: '2026-27' },
    years: [{ id: 'y1', name: '2026-27', due: 1500 }],
    lines: [
      {
        id: 'l1',
        name: 'Tuition fee',
        dueDate: '2026-04-10',
        net: 125000,
        paid: 123500,
        due: 1500,
        status: 'due',
      },
    ],
    totals: {
      total: 125000,
      discount: 0,
      paid: 123500,
      due: 1500,
      dueNow: 1500,
    },
    payments: [
      {
        id: 'r1',
        number: 'RC-1',
        paidOn: '2026-04-09',
        mode: 'cash',
        reference: null,
        amount: 123500,
        status: 'valid',
        receivedBy: 'Office',
        lines: [{ name: 'Tuition fee', amount: 123500 }],
      },
    ],
  },
  '/parent/children/c1/leaves': {
    items: [
      {
        id: 'lv1',
        fromDate: '2099-01-05',
        toDate: '2099-01-06',
        days: 2,
        reason: 'Family function',
        status: 'pending',
        note: null,
      },
    ],
  },
  '/parent/children/c1/id-card': {
    school,
    year: { name: '2026-27', endDate: '2027-03-31' },
    student: {
      name: 'Asha Verma',
      admissionNumber: 'A-1',
      rollNumber: 7,
      classLabel: 'Class 1',
      dateOfBirth: '2018-05-14',
      bloodGroup: 'B+',
      address: '12 MG Road',
      photo: null,
    },
    guardian: { name: 'Ravi Verma', relation: 'Father', mobile: '9000000001' },
  },
  '/parent/children/c1/admit-card': {
    school,
    year: { name: '2026-27' },
    exam: { name: 'Half Yearly' },
    student: {
      name: 'Asha Verma',
      admissionNumber: 'A-1',
      rollNumber: 7,
      classLabel: 'Class 1',
      fatherName: 'Ravi Verma',
    },
    papers: [
      {
        date: '2099-03-01',
        day: 'Sunday',
        subject: 'English',
        start: '09:00',
        end: '12:00',
        maxMarks: 80,
      },
    ],
    instructions: ['Bring this card.'],
  },
  '/parent/children/c1/report-card': {
    school,
    year: { name: '2026-27' },
    exam: { name: 'Half Yearly' },
    student: {
      name: 'Asha Verma',
      admissionNumber: 'A-1',
      rollNumber: 7,
      className: 'Class 1',
      sectionName: null,
      sectionCount: 0,
    },
    subjects: [
      {
        subject: 'English',
        marks: 60,
        outOf: 80,
        absent: false,
        grade: 'B1',
        passed: true,
      },
    ],
    totals: { marks: 60, outOf: 80, percent: 75, grade: 'B1', result: 'pass' },
    attendance: { present: 90, days: 100, percent: 90 },
    classTeacher: 'Meena Sharma',
    rank: null,
    remark: null,
    principalName: null,
  },
};

export const reportCard = ANSWERS['/parent/children/c1/report-card'] as {
  totals: object;
};

type Special = (data: any) => { status: number; body: unknown } | null;

/** Every call is answered from the table above; `special` answers one itself. */
export function serve(special: Record<string, Special> = {}) {
  const adapter = async (config: InternalAxiosRequestConfig) => {
    const url = String(config.url);
    const data = config.data ? JSON.parse(String(config.data)) : undefined;
    asked.push({ url, data });
    const own = special[url]?.(data);
    const status = own?.status ?? (url in ANSWERS ? 200 : 404);
    const response = {
      status,
      statusText: '',
      headers: {},
      config,
      data: own?.body ?? { success: status === 200, data: ANSWERS[url] ?? {} },
    };
    if (status >= 400) {
      throw new AxiosError('refused', 'ERR', config, {}, response);
    }
    return response;
  };
  api.defaults.adapter = adapter;
  authedApi.defaults.adapter = adapter;
  refreshApi.defaults.adapter = adapter;
}
