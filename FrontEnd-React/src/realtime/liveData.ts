import { academicsApi } from "../redux/api/academicsApi";
import { accountsApi } from "../redux/api/accountsApi";
import { attendanceApi } from "../redux/api/attendanceApi";
import { chatApi } from "../redux/api/chatApi";
import { classroomApi } from "../redux/api/classroomApi";
import { dashboardApi } from "../redux/api/dashboardApi";
import { documentsApi } from "../redux/api/documentsApi";
import { examsApi } from "../redux/api/examsApi";
import { historyApi } from "../redux/api/historyApi";
import { eventsApi } from "../redux/api/eventsApi";
import { expensesApi } from "../redux/api/expensesApi";
import { feesApi } from "../redux/api/feesApi";
import { inquiriesApi } from "../redux/api/inquiriesApi";
import { lettersApi } from "../redux/api/lettersApi";
import { onboardingApi } from "../redux/api/onboardingApi";
import { payrollApi } from "../redux/api/payrollApi";
import { permissionsApi } from "../redux/api/permissionsApi";
import { profileApi } from "../redux/api/profileApi";
import { requestsApi } from "../redux/api/requestsApi";
import { roleChangeApi } from "../redux/api/roleChangeApi";
import { staffApi } from "../redux/api/staffApi";
import { studentPickupApi } from "../redux/api/studentPickupApi";
import { studentsApi } from "../redux/api/studentsApi";
import { subscriptionApi } from "../redux/api/subscriptionApi";
import { tenantApi } from "../redux/api/tenantApi";
import { monitoringApi } from "../redux/api/monitoringApi";
import { timetableApi } from "../redux/api/timetableApi";
import { transportApi } from "../redux/api/transportApi";
import { whatsappApi } from "../redux/api/whatsappApi";

/**
 * Which cached reads a changed module of the API makes stale (docs/notifications.md > Live screens). RTK Query asks again only for
 * what is on screen and forgets the rest, so naming a read that is not open costs no request. A new slice or tag goes in here.
 */

/** One slice's stale tags: its name, and the action that marks them. */
export type Stale = [slice: string, tags: string[], invalidate: (tags: string[]) => { type: string; payload: unknown }];

function every<Tag extends string>(api: { reducerPath: string; util: { invalidateTags: (tags: Tag[]) => { type: string; payload: unknown } } }, ...tags: Tag[]): Stale {
  return [api.reducerPath, tags, (some) => api.util.invalidateTags(some as Tag[])];
}

const academics = every(academicsApi, "Structure", "ClassList", "Class", "AcademicYear");
const attendance = every(attendanceApi, "StudentAttendance", "TeacherAttendance", "MyAttendance", "StaffAttendance", "MyStaffAttendance", "StaffLeaves", "MyLeaves", "AttendanceQr", "PaidLeave");
// Whom one may write to follows the class teacher, the child's class and a closed login (docs/chat.md).
const chat = every(chatApi, "ChatPeople", "ChatStudents");
const classroom = every(classroomApi, "Calendar", "Leaves", "MyClasses", "Attendance", "Diary", "Tests", "Progress", "Reminder", "ClassAway", "Targets", "Feedback");
// The number on the menu's Leave row is on every screen: read again for a leave alone, not for every register and diary saved.
const leaveCounts = every(classroomApi, "LeaveCounts");
const dashboard = every(dashboardApi, "Dashboard");
// The money and the front office on the home page: the fees, the day book, salary and inquiries change it.
const office = every(dashboardApi, "Office");
const accounts = every(accountsApi, "DayBook");
const expenses = every(expensesApi, "Expenses", "Vendors");
const events = every(eventsApi, "Events", "EventStudents", "EventReceipts");
const payroll = every(payrollApi, "PayPeople", "PayMonth", "MySlips");
const inquiries = every(inquiriesApi, "Inquiries", "Inquiry");
// Change requests (docs/requests.md): asked, answered or used, the asker's and the admin's screens follow.
const requests = every(requestsApi, "Requests", "MyRequests", "RequestSettings");
const documents = every(documentsApi, "Documents", "Marksheet");
const exams = every(examsApi, "Exams", "Exam", "ClassExams", "MarksSheet", "ExamRoster", "ExamRooms", "MyExamDuties", "TeacherExams", "Results", "Release");
const fees = every(feesApi, "Fees", "StudentFees", "FeeAccount", "SpecialFees", "FeeConfirmers", "Leaving");
const letters = every(lettersApi, "Letters", "Letter", "MyLetters", "LetterTemplates");
const onboarding = every(onboardingApi, "Onboarding");
const permissions = every(permissionsApi, "Permissions", "RoleChoices");
const profile = every(profileApi, "Profile");
const staff = every(staffApi, "StaffMember", "StaffMediums", "StaffSettings");
// The lists a student's form picks from: the school's buses and staff.
const choices = every(studentsApi, "Choices");
// The main admin's own role: asked at the school, answered by the platform team.
const roleChange = every(roleChangeApi, "RoleChange");
const pickup = every(studentPickupApi, "PickupClasses", "PickupStudents", "PickupRegister");
const studentProfile = every(studentsApi, "StudentProfile");
const students = every(studentsApi, "StudentList", "Student", "Capacity", "StudentSettings", "StudentInactive", "StudentPromotion", "PromotionPast", "StudentProfile", "DocumentList", "StudentTags");
const subscription = every(subscriptionApi, "Pricing", "SchoolPlans", "Subscription");
const tenants = every(tenantApi, "Tenants", "Counts", "Overview", "Review", "QrRequests");
// The super admin's School health (its errors and logs): a log taken away shows on every open health screen.
const monitoring = every(monitoringApi, "Health", "Logs");
const timetable = every(timetableApi, "TeacherMediums", "Subject", "Teacher", "Schedule", "Allotment", "Overview", "TeacherWeek", "Grid", "TeacherSettings", "SpecialDays", "Arrangement", "TeacherTimings", "SubjectChoices");
const transport = every(transportApi, "Transport");
const whatsapp = every(whatsappApi, "WhatsApp");

/** The key is the first part of the API address the save went to (/api/v1/<module>/…); `leaves` comes beside it when the save was about a leave. */
const BY_AREA: Record<string, Stale[]> = {
  leaves: [leaveCounts],
  academics: [academics, students, timetable, classroom, exams, attendance, fees, pickup, dashboard, chat],
  students: [students, academics, classroom, exams, attendance, fees, pickup, documents, transport, dashboard, subscription, inquiries, office, events, requests, chat],
  "student-pickup": [pickup],
  subjects: [timetable, classroom, exams],
  staff: [staff, timetable, academics, classroom, attendance, profile, dashboard, payroll, requests, choices, chat],
  timetable: [timetable, classroom, attendance, dashboard],
  classroom: [classroom, attendance, pickup, dashboard, requests],
  attendance: [attendance, timetable, classroom, pickup, dashboard],
  exams: [exams, classroom, documents, requests],
  documents: [documents, students],
  // A parent gives a paper of their child from the app (2026-12-27): the student's page reads its documents again.
  parent: [classroom, attendance, dashboard, studentProfile],
  transport: [transport, choices],
  fees: [fees, dashboard, office, accounts],
  expenses: [expenses, accounts, office],
  // Events and functions (docs/events.md): their money is in the day book, and they are on the calendar.
  "school-events": [events, accounts, office, classroom],
  // A salary slip paid or an inquiry followed changes a line of "Needs your attention" too.
  payroll: [payroll, accounts, office, dashboard],
  accounts: [accounts],
  inquiries: [inquiries, office, dashboard, requests],
  requests: [requests],
  permissions: [permissions],
  profile: [profile, staff, timetable, requests],
  plans: [subscription],
  subscription: [subscription],
  letters: [letters],
  // The super admin acting on a school: approving it, its features and WhatsApp, or answering its admin's role change.
  tenants: [tenants, subscription, whatsapp, roleChange, profile, onboarding],
  monitoring: [monitoring],
  "role-change": [roleChange, profile],
  whatsapp: [whatsapp, tenants],
  onboarding: [onboarding, tenants, academics],
};

// Every save is a new line of the History panel (docs/history.md): read again only while the panel is open.
const history = every(historyApi, "History");

export const staleForAreas = (areas: string[]): Stale[] => {
  const stale = areas.flatMap((area) => BY_AREA[area] ?? []);
  return stale.length > 0 ? [...stale, history] : stale;
};

/** Everything: after a break in the line there is no knowing what was missed. */
export const everything = (): Stale[] => staleForAreas(Object.keys(BY_AREA));
