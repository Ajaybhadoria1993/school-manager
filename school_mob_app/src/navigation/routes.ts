import {
  createNavigationContainerRef,
  useNavigation,
  type NavigationProp,
} from '@react-navigation/native';
import type { DiaryItem } from '@/features/classwork/model';
import type { TakeMoney } from '@/features/events/ui/EventScreen';
import type { SheetRef } from '@/features/exams/model';
import { FEATURE_OFF_WORDS, isPageOff } from '@/core/features/features';
import { showToast } from '@/shared/ui/toast';
import { PAGES } from '@/features/pages/registry';
import type { DiaryReading } from '@/features/pages/types';
import type { HistoryScope } from '@/features/history/scope';

export type RootRoutes = {
  Login: undefined;
  ForgotPassword: { email?: string } | undefined;
  Main: undefined;
  Notifications: undefined;
  Calendar: undefined;
  Students: undefined;
  ChatThread: { userId: string; name: string };
  MyLeave: undefined;
  /** One of my letters (features/office). */
  Letter: { id: string };
  /** Make a joining or experience letter for a teacher or staff member (features/office). */
  MakeLetter: {
    type: 'teacher' | 'staff';
    personId: string;
    kind: 'joining' | 'experience';
  };
  MyDocuments: undefined;
  /** The school bus the school gave me, with where it is now (features/personbus). */
  MyBus: undefined;
  /** Change requests for the school admin (features/requests). */
  Requests: undefined;
  /** The joining documents of a teacher or staff member, opened by the school. */
  PersonDocuments: { base: string; name: string; files?: string };
  MyClass: { view?: 'students' | 'attendance' } | undefined;
  Student: { id: string };
  /** A student's, teacher's or staff member's attendance for the whole session (features/attendance). */
  AttendanceSummary: {
    kind: 'student' | 'teacher' | 'staff' | 'me';
    id: string;
    name: string;
  };
  /** What a student lacks after a bulk upload, to fill in (features/students/fillIn). */
  StudentFillIn: { id: string };
  /** Add student: the form in steps (features/students/admit). */
  /** `inquiryChildId`: which child of the inquiry is being admitted (2026-12-29: an inquiry may name several). */
  AdmitStudent: { inquiryId?: string; inquiryChildId?: string } | undefined;
  /** Add teacher: the form in steps (features/teachers/add). */
  AddTeacher: undefined;
  /** Add staff: a person who works for the school without teaching (features/staff/add). */
  AddStaff: undefined;
  /** Write down a family that asked about admission, or (kind) a teacher, a staff member or anyone else who came (features/inquiries). */
  /** `inquiryId`: Change a family's inquiry on the same screen (its children added and taken off). */
  AddInquiry: { kind?: 'teacher' | 'staff' | 'other'; inquiryId?: string } | undefined;
  /** Hand a child over at the gate: who has come, a photo, Save (features/office/ui/PickupScreen). */
  Pickup: { studentId?: string } | undefined;
  /** Take a fee payment for a student, then send the receipt (features/accounts). */
  CollectFee: {
    studentId: string;
    name: string;
    dueNow: number;
    mobile: string | null;
    /** What to start with, when one fee was chosen. */
    amount?: number;
    /** An earlier year, when its fees are being paid. */
    yearId?: string;
  };
  /** One student's fees: what is paid and left, the next fee, the receipts (features/accounts). */
  StudentFees: { studentId: string; name: string };
  /** One class's fees: each fee, how the yearly fee is paid, the discount for paying at once (features/accounts). */
  ClassFees: { id: string; name: string };
  /** Write an expense (features/accounts). */
  AddExpense: undefined;
  /** Pay one salary slip (features/accounts). */
  PaySalary: { slipId: string; name: string; net: number };
  /** Events and functions: the list, one event, add or change one, take a child's money (features/events). */
  Events: undefined;
  Event: { id: string };
  EventForm: { id?: string } | undefined;
  EventPay: TakeMoney;
  /** A page that shows the school's data (features/pages). */
  Page: { title: string };
  Classwork: undefined;
  SyllabusTarget: undefined;
  /** One class's week of periods with their times, subjects and teachers (Class timetables). */
  ClassTimetable: { classId: string; sectionId: string | null; label: string };
  /** One exam's time table: days, papers, time and classes (Exam). */
  ExamTimetable: { id: string; title: string; sub?: string; teacher?: boolean };
  /** The class work and homework of one subject, read in full (Teacher Daily Report). */
  DiaryRead: DiaryReading;
  DiaryWrite: { item: DiaryItem; date: string };
  AttendanceDay: undefined;
  /** Feedback about a child: the children of my class, and one child's notes (features/feedback). */
  Feedback: undefined;
  StudentFeedback: { studentId: string; name: string };
  /** The school's list of all feedback (features/feedback). */
  FeedbackInbox: undefined;
  /** The school writes feedback (2026-12-30): find the child, then their feedback page. */
  PickFeedbackChild: undefined;
  /** A class test: its marks entered or read, and the test taken away (features/classtests). */
  ClassTestMarks: { id: string; title: string };
  /** Add a class test, or change the one of `id` (features/classtests). */
  AddClassTest: { id?: string } | undefined;
  /** The marks of one paper for one class (features/exams). */
  ExamMarks: { sheet: SheetRef; title: string };
  /** Every child's report card of a class the signed-in class teacher holds, to look at before publishing (features/exams). */
  ReportCards: {
    examId: string;
    classId: string;
    sectionId: string | null;
    label: string;
  };
  /** The school (admin or principal) sends a class's results to the parent app child by child, fees in view (features/exams). */
  SendToParents: {
    examId: string;
    classId: string;
    sectionId: string | null;
    label: string;
  };
  /** A class's marks on the school's marksheet template, child by child (features/exams). */
  Marksheet: { classId: string; sectionId: string | null; label: string };
  /** Who changed what and when, for the page it was opened from (features/history). */
  History: HistoryScope;
  /** The school's attendance QR, scanned with the camera (2026-12-08). */
  QrScan: undefined;
  /** Which child of a class takes which subject (features/students/subjects, 2026-12-22). */
  StudentSubjects: { classId: string; sectionId: string | null; label: string };
  /** The school's paid leave rule for teachers and staff (features/attendance, 2026-12-23). */
  PaidLeave: undefined;
  /** A page of the website that the app does not have. */
  ComingSoon: { title: string };
};

/** Opens a page of the website's menu: the app's own where it has one. */
export function openPage(
  navigation: Pick<NavigationProp<RootRoutes>, 'navigate'>,
  title: string,
) {
  if (isPageOff(title)) {
    showToast(FEATURE_OFF_WORDS, true);
    return;
  }
  if (title === 'Students') {
    navigation.navigate('Students');
  } else if (title === 'My leave') {
    navigation.navigate('MyLeave');
  } else if (title === 'Requests') {
    navigation.navigate('Requests');
  } else if (title === 'My bus') {
    navigation.navigate('MyBus');
  } else if (title === 'My documents') {
    navigation.navigate('MyDocuments');
  } else if (title === 'My class') {
    navigation.navigate('MyClass');
  } else if (title === 'Feedback') {
    navigation.navigate('Feedback');
  } else if (title === 'Feedback Inbox') {
    navigation.navigate('FeedbackInbox');
  } else if (title === 'Class attendance') {
    navigation.navigate('MyClass', { view: 'attendance' });
  } else if (title === 'CW & Homework') {
    navigation.navigate('Classwork');
  } else if (title === 'Syllabus & Target') {
    navigation.navigate('SyllabusTarget');
  } else if (title === 'Events & functions') {
    navigation.navigate('Events');
  } else if (title === 'Student attendance') {
    navigation.navigate('AttendanceDay');
  } else if (title === 'Paid leave') {
    navigation.navigate('PaidLeave');
  } else if (PAGES[title]) {
    navigation.navigate('Page', { title });
  } else {
    navigation.navigate('ComingSoon', { title });
  }
}

/** The navigator, for what happens outside a page (a tap on a push notification). */
export const navigationRef = createNavigationContainerRef<RootRoutes>();

export const useRootNavigation = () =>
  useNavigation<NavigationProp<RootRoutes>>();
