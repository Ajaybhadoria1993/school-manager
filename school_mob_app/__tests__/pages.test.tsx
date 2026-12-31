/** Every data page of the More menu reads the school's API and shows what comes back. */
import React from 'react';
import { Linking, Text, TextInput } from 'react-native';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authedApi } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import type { AuthUser } from '@/core/session/types';
import { MENU } from '@/features/more/menu';
import { PAGES } from '@/features/pages/registry';
import { PageViewScreen } from '@/features/pages/ui/PageViewScreen';

const mockNavigate = jest.fn();
jest.mock('@/navigation/routes', () => ({
  useRootNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }),
}));

const paper = {
  label: 'Insurance',
  expiry: '2026-12-20',
  status: 'soon',
  daysLeft: 14,
};
const record = (status: string) => ({
  date: '2026-12-06',
  status,
  checkedInTime: '08:30',
  lateByMinutes: null,
  log: [],
});
const sheetDay = { holiday: null, working: true };
const exam = {
  id: 'e1',
  name: 'Half Yearly',
  typeLabel: 'Half yearly',
  startDate: '2026-12-01',
  endDate: '2026-12-10',
  status: 'running',
  paperCount: 4,
  classCount: 3,
  note: null,
};
const feeStudent = {
  studentId: 's1',
  name: 'Riya Sharma',
  admissionNumber: 'A1',
  classLabel: 'Class 5',
  due: 2500,
  dueNow: 2500,
  late: 0,
  previousDue: 0,
  total: 12000,
  paid: 9500,
  left: false,
  guardian: { name: 'Mr Sharma', mobile: '9876500000' },
};

const answers: Record<string, unknown> = {
  '/staff/teachers': {
    items: [
      {
        id: 't1',
        name: 'Meena Rao',
        mobile: '9876500001',
        email: 'meena@x.test',
        employeeCode: 'T1',
        designation: 'PGT',
        isActive: true,
        login: { pending: false, isActive: true },
        classTeacherOf: ['Class 5'],
        assignments: [{ label: 'Class 5', subjectNames: ['Maths'] }],
        custom: { c_pan00001: 'ABCDE1234F', c_police001: false },
      },
    ],
  },
  '/staff/teachers/settings': {
    fields: {},
    customFields: [
      { key: 'c_pan00001', label: 'PAN number', type: 'text', options: [], mode: 'required' },
      { key: 'c_police001', label: 'Police check', type: 'yesNo', options: [], mode: 'optional' },
      { key: 'c_old00001', label: 'Old field', type: 'text', options: [], mode: 'hidden' },
    ],
  },
  '/staff/members/settings': {
    fields: {},
    customFields: [
      { key: 'c_aadh0001', label: 'Aadhaar card number', type: 'text', options: [], mode: 'optional' },
      { key: 'c_medi0001', label: 'Medical date', type: 'date', options: [], mode: 'optional' },
      { key: 'c_size0001', label: 'Shoe size', type: 'number', options: [], mode: 'optional' },
    ],
  },
  '/staff/teachers/summary': {
    teaching: 9,
    classTeachers: 4,
    withoutClasses: 1,
    left: 2,
  },
  '/staff/members': {
    items: [
      {
        id: 'm1',
        name: 'Suresh Yadav',
        roleLabel: 'Receptionist',
        mobile: '9876500002',
        status: 'active',
        alsoTeacher: false,
        gender: 'Male',
        dateOfBirth: '1991-03-05',
        address: { line1: '12 Gandhi Road', city: 'Shivpuri', state: null, pincode: '473551' },
        custom: { c_aadh0001: '123412341234', c_medi0001: '2026-04-10' },
      },
    ],
    counts: { active: 1, invited: 0, inactive: 0 },
  },
  '/academics/structure': {
    academicYear: { name: '2026-27' },
    departments: [{ id: 'd1', name: 'Primary', classCount: 1 }],
    classes: [
      {
        id: 'c1',
        name: 'Class 5',
        order: 5,
        departmentId: 'd1',
        capacity: 40,
        sections: [{ id: 'x1', name: 'A', capacity: 40, room: 'Room 12' }],
      },
    ],
    totals: { departments: 1, classes: 1, sections: 1 },
  },
  '/academics/academic-years': [
    {
      id: 'y1',
      name: '2026-27',
      startDate: '2026-04-01',
      endDate: '2027-03-31',
      status: 'active',
      activatedAt: null,
    },
  ],
  '/students/promotions/pending': {
    year: { name: '2026-27' },
    items: [
      {
        studentId: 's9',
        name: 'Karan Singh',
        admissionNumber: 'A9',
        className: 'Class 4',
        sectionName: null,
        nextClassName: 'Class 5',
        percent: 71,
      },
    ],
  },
  '/timetable/schedules': {
    items: [
      {
        id: 'sc1',
        name: 'Primary timing',
        days: [1, 2, 3, 4, 5, 6],
        scope: 'all',
        classIds: [],
        departmentId: null,
        periods: 2,
        slots: [
          { kind: 'period', label: 'Period 1', start: '08:00', end: '08:40' },
          { kind: 'period', label: 'Period 2', start: '08:40', end: '09:20' },
        ],
      },
    ],
  },
  '/timetable/overview': {
    academicYear: { name: '2026-27' },
    summary: { units: 1, published: 1, draft: 0, none: 0 },
    units: [
      {
        classId: 'c1',
        sectionId: null,
        label: 'Class 5',
        subjects: 6,
        filled: 40,
        total: 48,
        withoutTeacher: 0,
        status: 'published',
        errors: 0,
        warnings: 0,
      },
    ],
  },
  '/classroom/day-diary': {
    holiday: null,
    items: [
      {
        classId: 'c1',
        sectionId: null,
        classLabel: 'Class 5',
        subjectId: 'sub1',
        subjectName: 'Maths',
        teacherName: 'Meena Rao',
        teacherAway: null,
        times: [{ start: '08:00', end: '08:40' }],
        due: true,
        over: true,
        chapters: [],
        entry: {
          taught: 'Fractions',
          homework: 'Page 40',
          chapterId: null,
          writtenBy: { name: 'Meena Rao' },
          writtenAt: '2026-12-06T05:02:00.000Z',
          editedAt: '2026-12-06T05:02:00.000Z',
        },
      },
      // A subject the class has, with no period today and nothing written: not a lesson of the day.
      {
        classId: 'c1',
        sectionId: null,
        classLabel: 'Class 5',
        subjectId: 'sub2',
        subjectName: 'Art',
        teacherName: 'Meena Rao',
        teacherAway: null,
        times: [],
        due: false,
        over: true,
        chapters: [],
        entry: null,
      },
      // Periods over, nothing written: Not given. A period still to come: Not yet.
      {
        classId: 'c1',
        sectionId: null,
        classLabel: 'Class 5',
        subjectId: 'sub3',
        subjectName: 'Science',
        teacherName: 'Meena Rao',
        teacherAway: null,
        times: [{ start: '09:00', end: '09:40' }],
        due: true,
        over: true,
        chapters: [],
        entry: null,
      },
      // Its teacher is away: counted as Away, not as Not given.
      {
        classId: 'c1',
        sectionId: null,
        classLabel: 'Class 5',
        subjectId: 'sub5',
        subjectName: 'Hindi',
        teacherName: 'Ravi Kumar',
        teacherAway: 'absent',
        times: [{ start: '10:00', end: '10:40' }],
        due: true,
        over: true,
        chapters: [],
        entry: null,
      },
      {
        classId: 'c1',
        sectionId: null,
        classLabel: 'Class 5',
        subjectId: 'sub4',
        subjectName: 'Drawing',
        teacherName: 'Meena Rao',
        teacherAway: null,
        times: [{ start: '15:00', end: '15:40' }],
        due: true,
        over: false,
        chapters: [],
        entry: null,
      },
    ],
  },
  '/exams': { items: [exam], inactive: 0 },
  '/exams/teacher': {
    items: [exam],
    exam: {
      ...exam,
      papers: [
        {
          id: 'p1',
          subject: { name: 'English' },
          date: '2026-12-03',
          startTime: '09:00',
          endTime: '11:00',
          maxMarks: 50,
          classes: [{ name: 'Class 5' }],
          myClassIds: ['c1'],
          holiday: null,
        },
      ],
      rooms: [],
    },
  },
  '/exams/e1': {
    ...exam,
    papers: [
      {
        id: 'p2',
        subject: { name: 'Maths' },
        date: '2026-12-04',
        startTime: '09:00',
        endTime: '11:00',
        classes: [{ name: 'Class 5' }, { name: 'Class 6' }],
        holiday: null,
      },
      {
        id: 'p1',
        subject: { name: 'English' },
        date: '2026-12-03',
        startTime: '09:00',
        endTime: '11:00',
        classes: [{ name: 'Class 5' }],
        holiday: null,
      },
    ],
  },
  '/exams/my-duties': { items: [] },
  '/exams/class': {
    items: [
      {
        id: 'e1',
        name: 'Half Yearly',
        typeLabel: 'Half yearly',
        startDate: '2026-12-01',
        endDate: '2026-12-10',
        papers: [
          {
            id: 'p1',
            subject: { name: 'English' },
            date: '2026-12-02',
            startTime: '09:00',
            endTime: '10:00',
            topic: null,
            maxMarks: 50,
            holiday: null,
          },
        ],
      },
    ],
  },
  '/classroom/tests/all': {
    items: [
      {
        id: 't1',
        subjectName: 'English',
        date: '2026-01-10',
        topic: 'Poems',
        maxMarks: 20,
        marked: 0,
        average: null,
        label: 'Class 5',
        by: 'Meena Rao',
        children: 30,
      },
    ],
    classes: [],
  },
  '/exams/teacher/results': {
    sheets: [
      {
        paperId: 'p1',
        classId: 'c1',
        sectionId: null,
        label: 'Class 5',
        subject: { name: 'English' },
        date: '2026-12-03',
        held: true,
        maxMarks: 50,
        children: 30,
        marked: 12,
      },
    ],
  },
  '/exams/e1/results': {
    classes: [
      {
        classId: 'c1',
        sectionId: null,
        label: 'Class 8',
        students: 21,
        subjects: 5,
        done: 3,
        average: 80,
        highest: 99,
      },
    ],
  },
  '/attendance/teachers': {
    days: [sheetDay],
    teachers: [
      {
        id: 't1',
        name: 'Meena Rao',
        employeeCode: 'T1',
        designation: 'PGT',
        records: [record('present')],
      },
    ],
    summary: { teachers: 1, present: 1, late: 0, absent: 0 },
  },
  '/attendance/staff': {
    days: [sheetDay],
    staff: [
      {
        id: 'm1',
        name: 'Suresh Yadav',
        employeeCode: null,
        designation: null,
        department: { label: 'Receptionist' },
        records: [record('late')],
      },
    ],
    summary: { staff: 1, present: 0, late: 1, absent: 0, leave: 0 },
  },
  '/attendance/qr': {
    schoolName: 'Sunrise School',
    branchName: null,
    code: 'ABC123',
    createdAt: '2026-11-01T00:00:00Z',
  },
  '/timetable/arrangements': {
    holiday: null,
    away: [
      {
        teacher: { id: 't2', name: 'Amit Pandey' },
        status: 'leave',
        lessons: [
          {
            label: 'Class 6',
            period: 2,
            start: '08:40',
            subjectName: 'Hindi',
            substitute: null,
          },
        ],
      },
    ],
  },
  '/attendance/leaves/waiting': {
    students: { new: 1, late: 0 },
    teachers: { new: 1, late: 2 },
    staff: { new: 0, late: 0 },
  },
  '/attendance/leaves': {
    items: [
      {
        id: 'l1',
        name: 'Vivek Jain',
        roleLabel: 'Teacher',
        fromDate: '2026-12-10',
        toDate: '2026-12-11',
        days: 2,
        reason: 'Wedding',
        status: 'pending',
        note: null,
        decidedBy: null,
      },
    ],
  },
  '/classroom/leaves': {
    items: [
      {
        id: 'sl1',
        student: { name: 'Riya Sharma', admissionNumber: 'A1' },
        label: 'Class 5',
        fromDate: '2026-12-08',
        toDate: '2026-12-08',
        days: 1,
        reason: 'Fever',
        appliedBy: 'Mr Sharma (Father)',
        status: 'pending',
        note: null,
        canDecide: true,
      },
    ],
  },
  // The page opens on today's students (2026-12-28, as the website's first tab); the register is the second tab.
  '/student-pickup/students': {
    total: 1,
    totalPages: 1,
    items: [
      {
        id: 's3',
        name: 'Aman Gupta',
        admissionNumber: 'A3',
        fatherName: 'Mr Gupta',
        place: { className: 'Class 2', sectionName: null, sectionCount: 1, rollNumber: 3 },
        pickup: { pickedUp: true, pickedUpByName: 'Mr Gupta', releasedAt: '2026-12-06T09:30:00Z', relation: 'Father' },
      },
    ],
  },
  '/student-pickup/register': {
    total: 1,
    totalPages: 1,
    items: [
      {
        id: 'pk1',
        studentName: 'Aman Gupta',
        admissionNumber: 'A3',
        className: 'Class 2',
        sectionName: null,
        pickedUpByName: 'Mr Gupta',
        relation: 'Father',
        mobile: null,
        note: null,
        releasedByName: 'Gate',
        releasedAt: '2026-12-06T09:30:00Z',
      },
    ],
  },
  '/fees/structure': {
    year: { name: '2026-27' },
    classes: [
      {
        id: 'c1',
        name: 'Class 5',
        items: [
          {
            id: 'i1',
            name: 'Tuition',
            group: 'yearly',
            amount: 12000,
            oldAmount: 11000,
            dueDate: null,
            optional: false,
          },
        ],
        totals: { yearly: 12000, newStudent: 12000, existingStudent: 11000 },
      },
    ],
  },
  '/fees/students': {
    year: { name: '2026-27' },
    summary: {
      total: 50000,
      paid: 30000,
      due: 20000,
      dueNow: 5000,
      late: 1000,
      today: 0,
      students: 20,
    },
    classes: [
      {
        id: 'c1',
        name: 'Class 5',
        students: 20,
        total: 50000,
        paid: 30000,
        due: 20000,
        dueNow: 5000,
      },
    ],
    items: null,
    count: 0,
    page: 1,
    pageSize: 50,
  },
  '/transport/summary': {
    vehicles: { total: 3, seats: 120 },
    attentionCount: 1,
  },
  '/inquiries': {
    items: [
      {
        id: 'q1',
        number: 'INQ-0001',
        parentName: 'Rohit Sharma',
        mobile: '9876500001',
        childName: 'Aarav Sharma',
        className: 'Class 1',
        session: '2027-2028',
        sourceLabel: 'Walk-in',
        status: 'visited',
        statusLabel: 'Visited',
        nextFollowUp: '2026-12-10',
        overdue: false,
        followUpCount: 0,
        lastTalk: null,
      },
    ],
    hasMore: false,
    counts: {
      kinds: { student: 1, teacher: 1, staff: 0, other: 0 },
      open: 3,
      dueToday: 1,
      overdue: 0,
      byStatus: { new: 1, follow_up: 1, visited: 1, admitted: 2, not_interested: 4 },
    },
  },
  '/inquiries/people': {
    items: [
      {
        id: 'p1',
        kind: 'teacher',
        name: 'Kavita Rao',
        mobile: '9876500011',
        email: null,
        wants: 'Mathematics',
        notes: 'Can join in April',
        resume: { name: 'kavita cv.pdf' },
        createdAt: '2026-12-08T10:00:00.000Z',
      },
    ],
    hasMore: false,
    counts: { student: 1, teacher: 1, staff: 0, other: 0 },
  },
  '/transport/vehicles': {
    items: [
      {
        id: 'v1',
        number: 'Bus 1',
        registrationNumber: 'MP09 AB 1234',
        typeLabel: 'Bus',
        seats: 40,
        model: null,
        isActive: true,
        trackingOn: true,
        papers: [paper],
        routes: ['Route A'],
      },
    ],
  },
  '/transport/drivers': {
    items: [
      {
        id: 'dr1',
        name: 'Ramesh Kumar',
        role: 'driver',
        mobile: '9876500009',
        emergencyMobile: null,
        licenseNumber: 'DL1',
        license: null,
        joiningDate: null,
        routes: ['Route A'],
      },
    ],
  },
  '/transport/routes': {
    items: [
      {
        id: 'r1',
        name: 'Route A',
        vehicle: { number: 'Bus 1' },
        driver: { name: 'Ramesh Kumar', mobile: '9876500009' },
        attendant: null,
        morningStart: '07:00',
        afternoonStart: null,
        stops: [
          { name: 'Market', pickupTime: '07:20', dropTime: null, fee: null },
        ],
        riders: 25,
      },
    ],
  },
  '/transport/tracking/live': {
    liveWithinSeconds: 120,
    items: [
      {
        vehicleId: 'v1',
        number: 'Bus 1',
        routes: ['Route A'],
        driver: { name: 'Ramesh Kumar', mobile: '9876500009' },
        position: {
          lat: 23.2,
          lng: 77.4,
          speedKmph: 52,
          recordedAt: new Date().toISOString(),
          ageSeconds: 10,
        },
        speedLimitKmph: 40,
        today: { topSpeedKmph: 55, overCount: 2 },
      },
    ],
  },
  '/letters': {
    schoolName: 'Sunrise',
    people: [
      {
        key: 'teacher-t1',
        name: 'Meena Rao',
        post: 'PGT',
        employeeCode: 'T1',
        joiningDate: '2020-04-01',
        working: true,
        joining: { number: 'JL/1', issuedOn: '2020-04-02' },
        experience: null,
      },
    ],
  },
  '/letters/me': {
    items: [
      { id: 'lm1', number: 'JL/1', kind: 'joining', issuedOn: '2020-04-02' },
    ],
  },
  '/documents/certificates': {
    items: [
      {
        id: 'ce1',
        type: 'bonafide',
        number: 'BON/1',
        issuedOn: '2026-11-10',
        purpose: 'Passport',
        facts: { studentName: 'Riya Sharma', admissionNumber: 'A1' },
      },
    ],
  },

  '/permissions': {
    groups: [
      {
        key: 'g',
        label: 'Students',
        items: [{ key: 'students.view', label: 'See students' }],
      },
    ],
    profiles: [
      {
        key: 'accountant',
        label: 'Accountant',
        kind: 'staff',
        permissions: ['students.view'],
        isDefault: true,
        people: 2,
      },
    ],
  },
  '/subscription': {
    students: 240,
    priceSet: true,
    rate: 20,
    monthly: 4800,
    yearly: 50000,
    state: 'paid',
    freeTill: '2026-06-01',
    paidTill: '2027-03-31',
    validTill: '2027-03-31',
    daysLeft: 115,
    payments: [
      {
        id: 'pay1',
        number: 'SUB/1',
        cycle: 'yearly',
        amount: 50000,
        status: 'paid',
        paidOn: '2026-11-01',
        from: '2026-11-01',
        to: '2027-03-31',
      },
    ],
  },
  '/profile': {
    name: 'Anuj Admin',
    email: 'anuj@x.test',
    username: null,
    roleLabel: 'School admin',
    mobile: '9876500100',
    designation: null,
    gender: null,
    dateOfBirth: null,
    qualification: null,
    address: { line1: null, city: 'Bhopal', state: null, pincode: null },
    job: null,
    ownFields: [
      { key: 'c_aadh0001', label: 'Aadhaar card number', type: 'text', value: '123412341234' },
      { key: 'c_police001', label: 'Police check', type: 'yesNo', value: true },
      { key: 'c_size0001', label: 'Shoe size', type: 'number', value: null },
    ],
  },
};

/** The first word of each page that proves its rows were drawn. */
const EXPECT: Record<string, string> = {
  Teachers: 'Meena Rao',
  Staff: 'Suresh Yadav',
  Inquiries: 'Aarav Sharma',
  'Teacher timetable': 'Meena Rao',
  'Exam timetable': 'Class 5',
  Classes: 'Class 5',
  'Academic years': '2026-27',
  Promotion: 'Karan Singh',
  // The whole school's timing, with the classes that follow it.
  'School timings': 'Whole school',
  'Class timetables': 'Made',
  'Teacher Daily Report': 'Class 5 · Maths',
  Exam: 'Half Yearly',
  'My exams': 'Exam time table',
  Result: 'Class 5 · English',
  'School results': 'Class 8',
  'Class tests': 'English: Poems',
  'School class tests': 'English: Poems',
  'Teacher attendance': 'Meena Rao',
  'Staff attendance': 'Suresh Yadav',
  'QR attendance': 'Sunrise School',
  Leave: 'Riya Sharma',
  'Student leave': 'Riya Sharma',
  Arrangements: 'Amit Pandey',
  'Student pickup': 'Aman Gupta',
  'Fee structure': 'Class 5',
  'Student fees': 'Class 5',
  Vehicles: 'Bus 1',
  Drivers: 'Ramesh Kumar',
  Routes: 'Route A',
  'Live tracking': 'Bus 1',
  Letters: 'Meena Rao',
  'My letters': 'Joining letter',
  Documents: 'Riya Sharma',
  Permissions: 'Accountant',
  Subscription: 'Payments',
  Settings: 'Anuj Admin',
};

const asked: { url: string; params: Record<string, unknown> }[] = [];

function serve() {
  authedApi.defaults.adapter = async config => {
    const url = String(config.url);
    asked.push({
      url,
      params: (config.params ?? {}) as Record<string, unknown>,
    });
    return {
      status: 200,
      statusText: '',
      headers: {},
      config,
      data: {
        success: true,
        data:
          url === '/fees/students' && (config.params?.show === 'due' || config.params?.q)
            ? {
                ...(answers[url] as object),
                items:
                  config.params?.q === 'nofee'
                    ? [{ ...feeStudent, name: 'Kabir Rao', total: 0, paid: 0, due: 0, dueNow: 0 }]
                    : [feeStudent],
                count: 1,
              }
            : answers[url] ?? { items: [] },
      },
    };
  };
}

let client: QueryClient;
let tree: ReactTestRenderer.ReactTestRenderer;

const settle = async () => {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    });
  }
};

const words = () =>
  tree.root
    .findAllByType(Text)
    .map(node => [node.props.children].flat().join(''))
    .join('\n');

async function show(title: string) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await act(async () => {
    tree = ReactTestRenderer.create(
      <QueryClientProvider client={client}>
        <PageViewScreen title={title} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

beforeEach(() => {
  asked.length = 0;
  serve();
  useSession.setState({
    user: {
      id: 'me',
      name: 'Anuj',
      role: 'school_admin',
      tenantId: 's1',
    } as AuthUser,
    tenant: {
      id: 's1',
      name: 'Sunrise School',
      isActive: true,
      approvalStatus: 'approved',
    },
  });
});

afterEach(async () => {
  await act(async () => tree?.unmount());
  client?.clear();
});

it('has a page for every title of the menu that is not an own screen', () => {
  const own = [
    'Students',
    'My leave',
    'My documents',
    'My bus',
    'My class',
    'Feedback',
    'Feedback Inbox',
    'Class attendance',
    'CW & Homework',
    'Syllabus & Target',
    'Student attendance',
    'Events & functions',
    'Requests',
    'Paid leave',
  ];
  const missing = MENU.map(m => m.title).filter(
    t => !own.includes(t) && !PAGES[t],
  );
  expect(missing).toEqual([]);
  expect(PAGES.Settings).toBeDefined();
});

describe.each(Object.keys(EXPECT))('%s', title => {
  it('shows the school’s data', async () => {
    await show(title);
    const text = words();
    expect(text).toContain(EXPECT[title]);
    expect(text).not.toContain('Try again');
  });
});

it('asks for the open tab and the open day', async () => {
  await show('Teacher attendance');
  const call = asked.find(a => a.url === '/attendance/teachers');
  expect(call?.params.from).toBe(call?.params.to);
});

it('opens a row to show its lines', async () => {
  await show('Vehicles');
  expect(words()).not.toContain('MP09 AB 1234');
  const row = tree.root
    .findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => row?.props.onPress());
  expect(words()).toContain('MP09 AB 1234');
});

it('Exam timetable opens a class to show its papers with the day and the time, read only', async () => {
  await show('Exam timetable');
  expect(words()).not.toContain('English');
  const row = tree.root
    .findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => row?.props.onPress());
  await act(async () => {
    await new Promise(r => setTimeout(r, 50));
  });
  const text = words();
  expect(text).toContain('Half Yearly');
  expect(text).toContain('English');
  expect(text).toContain('until 10:00 AM');
  const read = asked.find(a => a.url === '/exams/class');
  expect(read?.params).toEqual({ classId: 'c1', sectionId: 'x1' });
});

it('an exam of the school opens on its own screen with the time table, and the list reads nothing more', async () => {
  mockNavigate.mockClear();
  await show('Exam');
  const row = tree.root
    .findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => row?.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('ExamTimetable', {
    id: 'e1',
    title: 'Half Yearly',
    sub: expect.stringContaining('Half yearly'),
  });
  expect(asked.some(a => a.url === '/exams/e1')).toBe(false);
});

it('My exams shows the whole exam time table, not only my papers', async () => {
  await show('My exams');
  expect(words()).toContain('Exam time table');
  expect(words()).toContain('1 paper · 1 Dec – 10 Dec');
});

it('the exam time table of My exams opens on its own screen, read through the teacher route', async () => {
  mockNavigate.mockClear();
  await show('My exams');
  const row = tree.root.findAll(n => n.props.title === 'Half Yearly' && typeof n.props.onPress === 'function').at(0);
  await act(async () => row?.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('ExamTimetable', { id: 'e1', title: 'Half Yearly', sub: expect.any(String), teacher: true });
});

it('opens a marksheet of the teacher Result to enter its marks', async () => {
  mockNavigate.mockClear();
  await show('Result');
  const row = tree.root
    .findAll(
      node =>
        node.props.title === 'Class 5 · English' &&
        typeof node.props.onPress === 'function',
    )
    .at(0);
  await act(async () => row?.props.onPress());
  expect(mockNavigate).toHaveBeenCalledWith('ExamMarks', {
    sheet: { paperId: 'p1', classId: 'c1', sectionId: null },
    title: 'English',
  });
});

it('shows a failed read with a way to try again', async () => {
  authedApi.defaults.adapter = async config => {
    throw Object.assign(new Error('Network Error'), {
      config,
      isAxiosError: true,
    });
  };
  await show('Teachers');
  expect(words()).toContain('Try again');
});

it('lists the students who owe fees under Due', async () => {
  await show('Student fees');
  const tab = tree.root
    .findAll(
      node =>
        node.props.accessibilityLabel === 'Due' &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => tab?.props.onPress());
  await settle();
  expect(words()).toContain('Riya Sharma');
  expect(words()).toContain('₹2,500 due');
});

describe("the school's own fields inside a teacher or a staff member (2026-12-21)", () => {
  const ARGS = { tab: 'active', date: '', from: '', to: '', picked: {}, choice: null, page: 1, search: '' };
  const linesOf = async (title: string) => {
    const view = await PAGES[title].load(ARGS);
    return view.sections.flatMap(s => s.rows).flatMap(r => r.details ?? []);
  };

  it("a teacher's card shows the fields the school asks, with their answers", async () => {
    const lines = await linesOf('Teachers');
    expect(lines).toContainEqual(['PAN number', 'ABCDE1234F']);
    expect(lines).toContainEqual(['Police check', 'No']);
    expect(lines.map(([label]) => label)).not.toContain('Old field');
  });

  it("a staff member's card shows gender, birthday, address and the school's own fields; an unanswered one is a dash", async () => {
    const lines = await linesOf('Staff');
    expect(lines).toContainEqual(['Gender', 'Male']);
    expect(lines).toContainEqual(['Date of birth', '5 Mar 2026'.replace('2026', '1991')]);
    expect(lines).toContainEqual(['Address', '12 Gandhi Road · Shivpuri · 473551']);
    expect(lines).toContainEqual(['Aadhaar card number', '123412341234']);
    expect(lines).toContainEqual(['Medical date', '10 Apr 2026']);
    expect(lines).toContainEqual(['Shoe size', '-']);
  });

  it('the list is still shown when the fields cannot be read', async () => {
    const usual = answers['/staff/members/settings'];
    const serveUsual = authedApi.defaults.adapter as (c: unknown) => Promise<never>;
    authedApi.defaults.adapter = async config => {
      if (String(config.url) === '/staff/members/settings') {
        throw Object.assign(new Error('Forbidden'), { config, isAxiosError: true });
      }
      return serveUsual(config);
    };
    const view = await PAGES.Staff.load(ARGS);
    expect(view.sections[0].rows[0].title).toBe('Suresh Yadav');
    expect(usual).toBeDefined();
  });

  it("a person's own details show them too", async () => {
    await show('Settings');
    expect(words()).toContain('Aadhaar card number');
    expect(words()).toContain('123412341234');
    expect(words()).toMatch(/Police check\nYes/);
    expect(words()).toMatch(/Shoe size\n-/);
  });
});

describe('the Add button beside the title (2026-12-07)', () => {
  const as = (role: string, permissions?: string[]) =>
    useSession.setState({
      user: { id: 'me', name: 'Priya', role, tenantId: 's1', permissions } as never,
    });
  const button = (label: string) =>
    tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');

  it.each([
    ['Teachers', 'Add teacher', 'AddTeacher'],
    ['Staff', 'Add staff', 'AddStaff'],
    ['Inquiries', 'Add inquiry', 'AddInquiry'],
  ])('%s has %s for the desk, and it opens the form', async (title, label, route) => {
    as('receptionist');
    mockNavigate.mockClear();
    await show(title);
    expect(button(label)).toHaveLength(1);
    await act(async () => button(label)[0].props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith(route);
  });

  it('Inquiries has the tabs Student, Teacher, Staff and Others; Teacher lists who came and Add opens the form for a teacher', async () => {
    as('receptionist');
    mockNavigate.mockClear();
    await show('Inquiries');
    for (const tab of ['Student', 'Teacher', 'Staff', 'Others']) {
      expect(tree.root.findAll(n => n.props.accessibilityLabel === tab && typeof n.props.onPress === 'function').length).toBeGreaterThan(0);
    }
    const teacher = tree.root.findAll(n => n.props.accessibilityLabel === 'Teacher' && typeof n.props.onPress === 'function').at(-1);
    await act(async () => teacher?.props.onPress());
    await settle();
    expect(words()).toContain('Kavita Rao');
    expect(words()).toContain('Mathematics');
    expect(asked.some(a => a.url === '/inquiries/people' && a.params.kind === 'teacher')).toBe(true);
    await act(async () => button('Add inquiry')[0].props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith('AddInquiry', { kind: 'teacher' });
  });

  it('the school admin gets Add inquiry too (2026-12-26)', async () => {
    as('school_admin');
    await show('Inquiries');
    expect(button('Add inquiry')).toHaveLength(1);
  });

  it('a desk without staff.add gets no Add staff', async () => {
    as('receptionist', ['staff.view']);
    await show('Staff');
    expect(button('Add staff')).toHaveLength(0);
  });
});

describe('the Teacher Daily Report (QA 2026-12-12)', () => {
  it('lists the lessons that have a period or a note that day, like the website, and counts only those', async () => {
    await show('Teacher Daily Report');
    expect(words()).toContain('Class 5 · Maths');
    expect(words()).not.toContain('Class 5 · Art');
    // How many of them have their class work, and their homework (2026-12-30).
    expect(words()).toMatch(/Class work\n1 of 4/);
    expect(words()).toMatch(/Homework\n1 of 4/);
    expect(words()).toContain('CW + HW');
  });

  it('a lesson whose period is not over is Not yet, and only the over ones count as Not given', async () => {
    await show('Teacher Daily Report');
    expect(words()).toContain('Not yet');
    expect(words()).toMatch(/Not given\n1/);
    expect(words()).toMatch(/Away\n1/);
  });
});

describe('Student fees search (QA 2026-12-12)', () => {
  it('on the Classes tab a typed name is asked of the server and the students found are listed', async () => {
    await show('Student fees');
    expect(words()).toContain('Class 5');
    asked.length = 0;
    const box = tree.root.findByType(TextInput);
    await act(async () => box.props.onChangeText('riya'));
    await act(async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 700));
    });
    await settle();
    expect(asked.some(a => a.url === '/fees/students' && a.params.q === 'riya')).toBe(true);
    expect(words()).toContain('Riya Sharma');
  });

  it('a student whose class has no fees yet is not told Paid', async () => {
    const view = await PAGES['Student fees'].load({ tab: 'all', date: '', from: '', to: '', picked: {}, choice: null, page: 1, search: 'nofee' });
    const row = view.sections[0].rows[0];
    expect(row.title).toBe('Kabir Rao');
    expect(row.tag).toBe('No fees set');
  });
});
it('Live tracking marks a bus that is over its limit and opens its place on a map', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await show('Live tracking');
  expect(words()).toContain('Too fast');
  expect(words()).toContain('52 km/h');
  const row = tree.root
    .findAll(
      node =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function',
    )
    .at(-1);
  await act(async () => row?.props.onPress());
  expect(words()).toContain('55 km/h');
  expect(words()).toContain('2 times');
  const map = tree.root
    .findAll(
      node =>
        node.props.title === 'Open in Google Maps' &&
        typeof node.props.onPress === 'function',
    )
    .at(0);
  await act(async () => map?.props.onPress());
  expect(open).toHaveBeenCalledWith(
    'https://www.google.com/maps/search/?api=1&query=23.2,77.4',
  );
  open.mockRestore();
});
