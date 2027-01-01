/** Every address the app calls, in one place. Paths are relative to `baseUrl`. */
import { env } from '@/core/config/env';

export const ApiEndpoints = {
  baseUrl: `${env.origin}/api/v1`,
  socketOrigin: env.origin,

  login: '/auth/login',
  googleLogin: '/auth/google',
  refreshToken: '/auth/refresh',
  logout: '/auth/logout',
  me: '/auth/me',
  forgotPassword: '/auth/forgot-password',

  notifications: '/notifications',
  readAllNotifications: '/notifications/read-all',
  readNotification: (id: string) => `/notifications/${id}/read`,
  registerDevice: '/notifications/devices',
  removeDevice: '/notifications/devices/remove',
  /** Who changed what and when (the History screen, docs/history.md). */
  history: '/history',
  /** "The app is open" (Login activity, docs/login-activity.md). */
  activityPing: '/login-activity/ping',

  myTeacherDay: '/attendance/teachers/me',
  markTeacherPresent: '/attendance/teachers/me/present',
  myStaffDay: '/attendance/staff/me',
  markStaffPresent: '/attendance/staff/me/present',
  undoTeacherPresent: '/attendance/teachers/me/undo',
  undoStaffPresent: '/attendance/staff/me/undo',
  scanQr: '/attendance/qr/scan',
  teacherHalfDay: '/attendance/teachers/me/half-day',
  staffHalfDay: '/attendance/staff/me/half-day',

  myTeacher: '/staff/teachers/me',
  myDayPeriods: '/timetable/my-day',
  calendar: '/classroom/calendar',

  schoolDashboard: '/dashboard/school',

  chatPeople: '/chat/people',
  chatPerson: (id: string) => `/chat/people/${id}`,
  chatStudents: '/chat/students',
  chatUnread: '/chat/unread',
  chatMessages: (id: string) => `/chat/${id}/messages`,
  chatRead: (id: string) => `/chat/${id}/read`,
  chatBlock: (id: string) => `/chat/${id}/block`,
  chatReport: (id: string) => `/chat/${id}/report`,
  chatHide: (id: string, messageId: string) =>
    `/chat/${id}/messages/${messageId}/hide`,
  chatReports: '/chat/reports',
  chatReportAct: (reportId: string) => `/chat/reports/${reportId}`,
  myLeaves: '/attendance/leaves/mine',
  cancelMyLeave: (id: string) => `/attendance/leaves/mine/${id}/cancel`,
  dayDiary: '/classroom/day-diary',
  diary: '/classroom/diary',
  targets: '/classroom/targets',
  syllabus: '/classroom/syllabus',
  progress: '/classroom/progress',
  examChapters: (paperId: string) => `/exams/papers/${paperId}/chapters`,
  chapterFile: (id: string) => `/exams/chapter-files/${id}`,
  diaryFile: (id: string) => `/classroom/diary/files/${id}`,
  myClass: '/classroom/my-class',
  feedback: '/classroom/feedback',
  feedbackInbox: '/classroom/feedback/all',
  myClassDay: '/classroom/my-class/attendance',
  classSheet: '/classroom/attendance',
  recordLeave: '/classroom/leaves/record',
  removeLeave: (id: string) => `/classroom/leaves/${id}/remove`,
  myLetter: (id: string) => `/letters/me/${id}`,
  myDocuments: '/profile/documents',
  teacherDocuments: (id: string) => `/staff/teachers/${id}/documents`,
  staffDocuments: (id: string) => `/staff/members/${id}/documents`,
  decideLeave: (id: string) => `/classroom/leaves/${id}/decide`,
  /** A teacher's or a staff member's (a child's is `decideLeave`). */
  decideStaffLeave: (id: string) => `/attendance/leaves/${id}/decide`,
  /** The teacher's periods on the days of a leave. */
  leavePeriods: (id: string) => `/attendance/leaves/${id}/periods`,
  examPartsToday: '/exams/teacher/today',
  examMarks: (paperId: string) => `/exams/papers/${paperId}/marks`,
  /** A class's marks on the school's marksheet template: `?classId&sectionId`. */
  classMarksheets: '/exams/marksheets',
  /** Every child's report card of a class, for the class teacher (and the school): `?classId&sectionId`. */
  examReportCards: (examId: string) => `/exams/${examId}/class-report-cards`,
  /** Publishes a class's report cards to the parents, or takes them back. */
  examPublish: (examId: string, on: boolean) =>
    `/exams/${examId}/${on ? 'publish' : 'unpublish'}`,
  /** The class teacher's remark on one child's report card (the school's own remark, from her own login). */
  examRemarks: (examId: string) => `/exams/${examId}/remarks`,
  /** A class's children with their fees and whether each is sent to the parent app (school admin and principal): GET `?classId&sectionId`, POST sends. */
  examRelease: (examId: string) => `/exams/${examId}/release`,
  /** Takes children back from the parent app. */
  examReleaseWithdraw: (examId: string) => `/exams/${examId}/release/withdraw`,
  classRegister: '/classroom/attendance/register',
  classAccess: '/classroom/attendance/access',
  myClassTimetable: '/timetable/my-class',
  myClassAway: '/classroom/my-class/teachers-away',
  myClassTeachers: '/classroom/my-class/teachers-attendance',
  myClassRegister: '/classroom/my-class/register',
  studentsDay: '/attendance/students/day',
  /** A person's attendance for the whole session (2026-12-23). */
  studentYear: (id: string) => `/attendance/students/${id}/summary`,
  teacherYear: (id: string) => `/attendance/teachers/${id}/summary`,
  staffYear: (id: string) => `/attendance/staff/${id}/summary`,
  /** The signed-in teacher's or staff member's own session, with their paid leave (2026-12-23). */
  myYear: '/attendance/me/summary',
  /** Who takes which subject of a class: GET `?classId&sectionId`, PUT the children that changed (features/students/subjects). */
  subjectChoices: '/subjects/choices',
  /** The school's paid leave rule: read and written whole (school admin and principal, `attendance.paidLeave`). */
  paidLeave: '/attendance/paid-leave',
  students: '/students',
  studentCounts: '/students/capacity',
  /** Who has an RTE seat and who is of a BPL family, by id: the tag beside every name. */
  studentTags: '/students/tags',
  inactiveStudents: '/students/inactive',
  student: (id: string) => `/students/${id}`,
  studentProfile: (id: string) => `/students/${id}/profile`,
  /** The student's photo and their parents' (2026-12-27): `{ photo }` and `{ photos: { [guardianId]: dataUrl } }`. */
  studentPhoto: (id: string) => `/documents/students/${id}/photo`,
  studentParentPhotos: (id: string) => `/documents/students/${id}/parent-photos`,
  /** The school's open routes with their bus and stops, for the School bus box of a student. */
  studentBusChoices: '/students/bus-choices',
  /** The school's open routes, for the School bus box of a teacher or a staff member. */
  personBusChoices: '/staff/bus-choices',
  teacherBus: (id: string) => `/staff/teachers/${id}/bus`,
  staffMemberBus: (id: string) => `/staff/members/${id}/bus`,
  /** The bus of whoever is signed in. */
  myBus: '/transport/my-bus',
  classStructure: '/academics/structure',
  /** Change requests (docs/requests.md). */
  requests: '/requests',
  myRequests: '/requests/mine',
  decideRequest: (id: string) => `/requests/${id}/decide`,
} as const;
