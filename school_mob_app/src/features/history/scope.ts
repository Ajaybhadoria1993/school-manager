/**
 * Which saves the History screen shows for the screen it was opened from (the website's utils/historyScope.ts, docs/history.md).
 * - A screen about one record (a student, an event, a class's timetable) shows everything that touched that record.
 * - A list screen shows its modules. The areas are the first part of the API address (/api/v1/<area>/…).
 * - Any other screen shows the whole school.
 * null: no History button there (forms that add something, one's own pages, chat).
 */
export interface HistoryScope {
  label: string;
  areas?: string[];
  record?: string;
}

const WHOLE_SCHOOL: HistoryScope = { label: 'Whole school' };
const ID = /\b[a-f\d]{24}\b/i;

/** Screens with no History button: they add something new, or are the person's own. */
const NONE = new Set([
  'Login',
  'ForgotPassword',
  'Notifications',
  'QrScan',
  'ChatThread',
  'ChatReports',
  'History',
  'ComingSoon',
  'AdmitStudent',
  'AddTeacher',
  'AddStaff',
  'AddInquiry',
  'AddExpense',
  'CollectFee',
  'PaySalary',
  'EventPay',
  'DiaryWrite',
  'MakeLetter',
  'Letter',
  'MyDocuments',
  'MyLeave',
]);

const list = (label: string, ...areas: string[]): HistoryScope => ({
  label,
  areas,
});

/** The website's menu pages the app shows through features/pages, by their title. */
const PAGE_AREAS: Record<string, HistoryScope | null> = {
  Expenses: list('Expenses', 'expenses'),
  Payroll: list('Payroll', 'payroll'),
  'Day book': list(
    'Day book',
    'fees',
    'expenses',
    'payroll',
    'school-events',
    'accounts',
  ),
  'My salary': null,
  Teachers: list('Teachers', 'staff'),
  Staff: list('Staff', 'staff'),
  Inquiries: list('Inquiries', 'inquiries'),
  Classes: list('Classes', 'academics'),
  'Academic years': list('Academic years', 'academics'),
  Promotion: list('Promotion', 'students'),
  'School timings': list('School timings', 'timetable'),
  'Class timetables': list('Class timetables', 'timetable', 'subjects'),
  'Teacher timetable': list('Teacher timetable', 'timetable'),
  'Teacher Daily Report': list('Daily report', 'classroom'),
  Syllabus: list('Syllabus', 'classroom'),
  'Teacher targets': list('Teacher targets', 'classroom'),
  Exam: list('Exam', 'exams'),
  'Exam timetable': list('Exam timetable', 'exams'),
  'My exams': list('Exams', 'exams'),
  Result: list('Results', 'exams'),
  'Class result': list('Results', 'exams'),
  'School results': list('Results', 'exams'),
  'Class tests': list('Class tests', 'classroom'),
  'School class tests': list('Class tests', 'classroom'),
  'Teacher attendance': list('Teacher attendance', 'attendance'),
  'Staff attendance': list('Staff attendance', 'attendance'),
  'QR attendance': list('QR attendance', 'attendance'),
  Leave: list('Leave', 'attendance', 'classroom'),
  'Student leave': list('Student leave', 'classroom'),
  Arrangements: list('Arrangements', 'timetable'),
  'Student pickup': list('Student pickup', 'student-pickup'),
  'Fee structure': list('Fee structure', 'fees'),
  'Student fees': list('Student fees', 'fees'),
  Vehicles: list('Vehicles', 'transport'),
  Drivers: list('Drivers', 'transport'),
  Routes: list('Routes', 'transport'),
  Letters: list('Letters', 'letters'),
  'My letters': null,
  Documents: list('Documents', 'documents'),
  'Document status': list('Document status', 'students', 'staff'),
  Permissions: list('Permissions', 'permissions'),
  Subscription: list('Subscription', 'subscription'),
  Settings: WHOLE_SCHOOL,
};

const one = (label: string, record: unknown): HistoryScope | null =>
  typeof record === 'string' && ID.test(record)
    ? { label, record }
    : WHOLE_SCHOOL;

export function historyScopeOf(
  route: string,
  params?: Record<string, unknown>,
): HistoryScope | null {
  if (NONE.has(route)) {
    return null;
  }
  switch (route) {
    case 'Student':
      return one('This student', params?.id);
    case 'StudentFees':
      return one('This student', params?.studentId);
    case 'Event':
    case 'EventForm':
      return params?.id ? one('This event', params.id) : null;
    case 'ClassTimetable':
      return one('This class', params?.classId);
    case 'MyPeriods':
      return list('My periods', 'timetable');
    case 'ExamTimetable':
      return one('This exam', params?.id);
    case 'PersonDocuments':
      return one('This person', ID.exec(String(params?.base ?? ''))?.[0]);
    case 'Students':
      return list('Students', 'students', 'documents');
    case 'Events':
      return list('Events', 'school-events');
    case 'Requests':
      return list('Requests', 'requests');
    case 'ExamMarks':
    case 'SubjectResult':
    case 'StudentResult':
      return list('Marks', 'exams');
    case 'AttendanceDay':
      return list('Attendance', 'attendance', 'classroom');
    case 'MyClass':
      return list('My class', 'classroom', 'attendance');
    case 'Classwork':
    case 'DiaryRead':
      return list('CW & HW', 'classroom');
    case 'SyllabusTarget':
      return list('Syllabus & Target', 'classroom');
    case 'Calendar':
      return list('Calendar', 'classroom');
    case 'Page': {
      const title = String(params?.title ?? '');
      return title in PAGE_AREAS ? PAGE_AREAS[title] : WHOLE_SCHOOL;
    }
    default:
      return WHOLE_SCHOOL;
  }
}

/** "firstName" → "First name"; "address › city" → "Address › city". */
export function fieldLabel(key: string): string {
  const words = key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
