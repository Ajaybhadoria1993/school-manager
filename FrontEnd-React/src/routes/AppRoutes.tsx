import type { ComponentType } from "react";
import { Navigate, createBrowserRouter, redirect, type RouteObject } from "react-router";
import { PageSpinner } from "../components/shared/PageSpinner";
import { mayConfirmFees } from "../utils/permissions";
import { RootLayout } from "./RootLayout";
import PermissionRoute from "./PermissionRoute";
import StudentPickupRoute from "./StudentPickupRoute";

/**
 * A route whose page is loaded when it is first visited (its own chunk), so the sign-in page does not
 * download the dashboard, and the dashboard does not download the review screens.
 */
const lazyRoute = (load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, "lazy"> => ({
  lazy: async () => ({ Component: (await load()).default }),
});

const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    hydrateFallbackElement: <PageSpinner />,
    children: [
      // Public pages. On the live site "/" is the landing page (../website, served by Caddy before this app). Inside this app the home
      // address is the sign-in page: the redirect is answered before anything is drawn, and what comes after the "/" goes with it.
      { path: "/", loader: ({ request }) => redirect(`/login${new URL(request.url).search}`) },
      { path: "login", ...lazyRoute(() => import("../pages/auth/Login")) },
      { path: "signup", ...lazyRoute(() => import("../pages/auth/Signup")) },
      { path: "forgot-password", ...lazyRoute(() => import("../pages/auth/ForgotPassword")) },
      { path: "reset-password", ...lazyRoute(() => import("../pages/auth/ResetPassword")) },
      { path: "accept-invite", ...lazyRoute(() => import("../pages/auth/AcceptInvite")) },
      // A teacher's or a staff member's login invitation (2026-11-26): they choose their password.
      { path: "set-password", ...lazyRoute(() => import("../pages/auth/SetPassword")) },
      // A driver's phone: no sign-in, the private link of the vehicle (after the #) is the proof. Shares the phone's GPS with the live map.
      { path: "driver-track", ...lazyRoute(() => import("../pages/driver/DriverTrack")) },
      // "Scan from phone": the QR code of a diary photo opens this on a phone. No sign-in: the code after the # is the proof.
      { path: "phone-upload", ...lazyRoute(() => import("../pages/phoneUpload/PhoneUploadPage")) },

      // A school admin whose school is not approved yet: the setup form and the waiting screen
      {
        path: "onboarding",
        ...lazyRoute(() => import("../Layouts/OnboardingLayout")),
        children: [{ index: true, ...lazyRoute(() => import("../pages/onboarding/Onboarding")) }],
      },

      // The signed-in app (needs a session and an approved school)
      {
        ...lazyRoute(() => import("../Layouts/MainLayout")),
        children: [
          { path: "dashboard", ...lazyRoute(() => import("../pages/dashboard/Dashboard")) },
          { path: "settings", ...lazyRoute(() => import("../pages/settings/Settings")) },
          // The school's administrator adds a branch (its address, boards, classes and timing); the API refuses anyone else.
          { path: "settings/branches/new", ...lazyRoute(() => import("../pages/settings/AddBranch")) },
          // The school's holidays and events: everyone of the school sees them; the people who run it change them (the API checks).
          // Messages between the people of the school (docs/chat.md); the page and the API say who may.
          { path: "chat", ...lazyRoute(() => import("../pages/chat/ChatPage")) },
          { path: "calendar", ...lazyRoute(() => import("../pages/calendar/CalendarPage")) },
          // Every leave the school answers (2026-12-30): the students' (a class teacher's classes'), the teachers' and the staff's (the API decides).
          { path: "leaves", ...lazyRoute(() => import("../pages/leaves/LeavesPage")) },
          // A teacher's or a staff member's own leave (2026-11-24): they apply and see the answer; the API says who may.
          { path: "my-leave", ...lazyRoute(() => import("../pages/leaves/MyLeavePage")) },
          // The school bus a teacher or a staff member rides, live (2026-12-15); the API says whose bus it is.
          { path: "my-bus", ...lazyRoute(() => import("../pages/transport/MyBus")) },
          { path: "my-salary", ...lazyRoute(() => import("../pages/accounts/MySalary")) },
          // The letters the school made for the signed-in teacher or staff member (docs/letters.md).
          { path: "my-letters", ...lazyRoute(() => import("../pages/letters/MyLetters")) },
          // Their own joining documents (docs/profiles.md).
          { path: "my-documents", ...lazyRoute(() => import("../pages/documents/MyDocumentsPage")) },
          // Change requests: the school admin (and the principal when allowed) accepts or declines them; the page and the API say who may.
          { path: "requests", ...lazyRoute(() => import("../pages/requests/RequestsPage")) },
          // A class's work: attendance (class teacher, the school), diary and tests (docs/parent-teacher-flow.md); the API checks who.
          // A teacher's own class and its students (a class teacher, a Mother teacher or a helper teacher).
          { path: "my-class", ...lazyRoute(() => import("../pages/classwork/MyClassPage")) },
          { path: "class-attendance", ...lazyRoute(() => import("../pages/classwork/ClassAttendancePage")) },
          { path: "class-timetable", ...lazyRoute(() => import("../pages/classwork/ClassTimetablePage")) },
          { path: "class-work/:classId", ...lazyRoute(() => import("../pages/classwork/ClassWorkPage")) },
          // CW & Homework: a teacher's day of class work to write, and a class teacher's class (the API checks who).
          { path: "class-diary", ...lazyRoute(() => import("../pages/classwork/ClassDiaryPage")) },
          // The chapters of the subjects a teacher teaches, and by when they will be finished (2026-12-30; the API lists only theirs).
          { path: "my-syllabus", ...lazyRoute(() => import("../pages/classwork/SyllabusTargetPage")) },
          // A teacher's Exams: the exam time table and the rooms with who is on duty (2026-12-03; the API checks who).
          { path: "my-exams", ...lazyRoute(() => import("../pages/exams/MyExamsPage")) },
          // A teacher's marksheets (2026-12-04; the API lists and takes only the subjects they teach).
          { path: "my-results", ...lazyRoute(() => import("../pages/exams/MyResultPage")) },
          // A teacher's class tests: set, marked and read here (2026-12-11; the API says who).
          { path: "class-tests", ...lazyRoute(() => import("../pages/exams/ClassTestsPage")) },
          { path: "class-tests/:testId", ...lazyRoute(() => import("../pages/exams/ClassTestPage")) },
          { path: "modules/:slug", ...lazyRoute(() => import("../pages/modules/ModulePreview")) },
          // The school's details are a section of Settings (2026-12-20).
          { path: "school", element: <Navigate to="/settings?tab=school" replace /> },
          // The pages of the school's work. The school admin and the principal open them all; anyone else opens the ones the school
          // allowed their kind of person (Permissions, docs/permissions.md): each group below is one or more keys. The API checks too.
          // School-wide setup pages and the legacy teacher-management address, which now redirects into the single Teacher section.
          {
            ...lazyRoute(() => import("./SchoolManagerRoute")),
            children: [
              { path: "attendance", ...lazyRoute(() => import("../pages/attendance/AttendanceRedirect")) },
              { path: "permissions", ...lazyRoute(() => import("../pages/permissions/Permissions")) },
              // Keep old bookmarks working while the teacher directory and management now share one page.
              { path: "school/teachers", element: <Navigate to="/teachers" replace /> },
              { path: "school/teachers/export", ...lazyRoute(() => import("../pages/school/TeacherExport")) },
              { path: "school/teachers/:id", ...lazyRoute(() => import("../pages/school/TeacherDetail")) },
              {
                ...lazyRoute(() => import("./RunningYearRoute")),
                children: [
                  { path: "school/teachers/new", ...lazyRoute(() => import("../pages/school/TeacherAdd")) },
                  { path: "school/teachers/import", ...lazyRoute(() => import("../pages/school/TeacherImport")) },
                  { path: "school/teachers/fields", ...lazyRoute(() => import("../pages/school/TeacherFields")) },
                  { path: "school/teachers/:id/edit", ...lazyRoute(() => import("../pages/school/TeacherEdit")) },
                  { path: "school/teachers/:id/assign-class", loader: ({ params }) => redirect(`/school/timetable?teacher=${params.id}`) },
                ],
              },
            ],
          },

          // Classes: School Class (the menu's Classes and Students are one page on two addresses; one class's own page and its timetable box).
          {
            element: <PermissionRoute keys={["classes.view"]} />,
            children: [
              { path: "school-class", ...lazyRoute(() => import("../pages/school/SchoolClass")) },
              { path: "school-class/students", ...lazyRoute(() => import("../pages/school/SchoolClass")) },
              { path: "school-class/:classId", ...lazyRoute(() => import("../pages/school/SchoolClassDetail")) },
              {
                element: <PermissionRoute keys={["timetable.view", "timetable.edit"]} />,
                children: [{ path: "school-class/:classId/timetable", ...lazyRoute(() => import("../pages/school/SchoolClassTimetable")) }],
              },
            ],
          },
          // The setup page that was here is part of the Classes page now (2026-11-29): its old address goes there.
          { path: "school/classes", element: <Navigate to="/school-class" replace /> },
          // A department's classes, Academic years and the Promotion: in the running year only (RunningYearRoute says so while a year that is over is open).
          {
            element: <PermissionRoute keys={["classes.manage"]} />,
            children: [
              {
                ...lazyRoute(() => import("./RunningYearRoute")),
                children: [
                  { path: "school/classes/departments/:departmentId", ...lazyRoute(() => import("../pages/school/DepartmentManage")) },
                ],
              },
            ],
          },
          {
            element: <PermissionRoute keys={["years.manage"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "school/academic-years", ...lazyRoute(() => import("../pages/school/AcademicYears")) }] }],
          },
          {
            element: <PermissionRoute keys={["promotion.manage"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "school/promotion", ...lazyRoute(() => import("../pages/school/Promotion")) }] }],
          },
          // Timetable (two pages, two menu entries): School timings and Class timetables; the old one-page-per-step addresses lead to the right one.
          {
            element: <PermissionRoute keys={["timetable.edit"]} />,
            children: [
              { path: "school/timings", ...lazyRoute(() => import("../pages/school/SchoolTimings")) },
              { path: "school/timetable", ...lazyRoute(() => import("../pages/school/ClassTimetables")) },
              { path: "school/teacher-timetable", ...lazyRoute(() => import("../pages/school/TeacherTimetables")) },
              { path: "school/timetable/timings", ...lazyRoute(() => import("../pages/school/TimetableRedirect")) },
              { path: "school/timetable/subjects", ...lazyRoute(() => import("../pages/school/TimetableSubjects")) },
              { path: "school/timetable/teachers", element: <Navigate to="/teachers" replace /> },
              { path: "school/timetable/class-subjects", ...lazyRoute(() => import("../pages/school/TimetableRedirect")) },
              { path: "school/timetable/class/:classId/:sectionId", ...lazyRoute(() => import("../pages/school/TimetableRedirect")) },
              { path: "school/timetable/teacher/:teacherId", ...lazyRoute(() => import("../pages/school/TimetableTeacherWeek")) },
            ],
          },
          // Exam timetable: made by whoever has Test & Exam, looked at by whoever has the timetable (2026-12-09; the Exam page's Exam Time Table tab went here).
          {
            element: <PermissionRoute keys={["timetable.edit", "exams.manage"]} />,
            children: [{ path: "school/exam-timetable", ...lazyRoute(() => import("../pages/school/ExamTimetable")) }],
          },
          // The day's arrangement, for the running year: a year that is over says so (2026-11-22). staffleaves.view: the teachers' and staff's leave
          // stood here until 2026-12-30, and an old link to it goes on to the Leave page.
          {
            element: <PermissionRoute keys={["timetable.edit", "staffleaves.view"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "school/arrangements", ...lazyRoute(() => import("../pages/school/Arrangements")) }] }],
          },
          // Teacher Daily Report: the school's day, teacher by teacher (the school, and staff with progress.view).
          {
            element: <PermissionRoute keys={["progress.view"]} />,
            children: [{ path: "teacher-activity", ...lazyRoute(() => import("../pages/progress/TeacherActivityPage")) }],
          },
          // Teaching progress was taken off (2026-12-03): an old bell line or bookmark lands on the home.
          { path: "teaching-progress", element: <Navigate to="/dashboard" replace /> },
          // Exam (its tabs Exams and Exam Time Table): the year's exams and tests, and one exam's timetable.
          {
            element: <PermissionRoute keys={["exams.manage"]} />,
            children: [
              { path: "school/exams", ...lazyRoute(() => import("../pages/school/Exams")) },
              // An exam has no page of its own (2026-12-09): an old link (a notification) lands on its timetable.
              { path: "school/exams/:id", loader: ({ params }) => redirect(`/school/exam-timetable?exam=${encodeURIComponent(params.id ?? "")}`) },
              { path: "school/results", ...lazyRoute(() => import("../pages/school/Results")) },
            ],
          },
          // What the admin had alone, given with a box (2026-12-20): every class's class tests, who signed in, what teachers wrote about children.
          {
            element: <PermissionRoute keys={["classtests.view"]} schoolWide />,
            children: [
              { path: "school/class-tests", ...lazyRoute(() => import("../pages/exams/ClassTestsPage")) },
              { path: "school/class-tests/:testId", ...lazyRoute(() => import("../pages/exams/ClassTestPage")) },
            ],
          },
          { element: <PermissionRoute keys={["loginactivity.view"]} schoolWide />, children: [{ path: "login-activity", ...lazyRoute(() => import("../pages/loginActivity/LoginActivity")) }] },
          { element: <PermissionRoute keys={["feedback.view"]} schoolWide />, children: [{ path: "feedback-inbox", ...lazyRoute(() => import("../pages/feedback/FeedbackInbox")) }] },
          // Teachers: one directory for active and inactive teachers, their school-wide management actions, and teacher details/forms.
          {
            element: <PermissionRoute keys={["teachers.view"]} />,
            children: [
              // The teachers who left are the Inactive tab of the Teachers page; the old address leads there.
              { path: "teachers/inactive", ...lazyRoute(() => import("../pages/teachers/InactiveTeachersRedirect")) },
              { path: "teachers", ...lazyRoute(() => import("../pages/teachers/TeacherDirectory")) },
              { path: "teachers/:id", ...lazyRoute(() => import("../pages/school/TeacherDetail")) },
            ],
          },
          // Export: the Excel's columns and the file before it is made (a closed year can be exported too).
          {
            element: <PermissionRoute keys={["teachers.export"]} />,
            children: [{ path: "teachers/export", ...lazyRoute(() => import("../pages/school/TeacherExport")) }],
          },
          {
            element: <PermissionRoute keys={["teachers.add"]} />,
            children: [
              {
                ...lazyRoute(() => import("./RunningYearRoute")),
                children: [
                  { path: "teachers/new", ...lazyRoute(() => import("../pages/school/TeacherAdd")) },
                  { path: "teachers/import", ...lazyRoute(() => import("../pages/school/TeacherImport")) },
                ],
              },
            ],
          },
          {
            element: <PermissionRoute keys={["teachers.edit"]} />,
            children: [
              {
                ...lazyRoute(() => import("./RunningYearRoute")),
                children: [
                  { path: "teachers/:id/edit", ...lazyRoute(() => import("../pages/school/TeacherEdit")) },
                  // Assign class is on the class timetables now; an old link leads there.
                  { path: "teachers/:id/assign-class", loader: ({ params }) => redirect(`/school/timetable?teacher=${params.id}`) },
                ],
              },
            ],
          },
          {
            element: <PermissionRoute keys={["teachers.settings"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "teachers/fields", ...lazyRoute(() => import("../pages/school/TeacherFields")) }] }],
          },
          // Staff: the people who work for the school without teaching (a role each, with a username and password the school makes).
          {
            element: <PermissionRoute keys={["staff.view"]} />,
            children: [
              { path: "staff", ...lazyRoute(() => import("../pages/staff/StaffDirectory")) },
              { path: "staff/:id", ...lazyRoute(() => import("../pages/staff/StaffDetail")) },
            ],
          },
          {
            element: <PermissionRoute keys={["staff.settings"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "staff/fields", ...lazyRoute(() => import("../pages/staff/StaffFields")) }] }],
          },
          {
            element: <PermissionRoute keys={["staff.add"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "staff/new", ...lazyRoute(() => import("../pages/staff/StaffAdd")) }] }],
          },
          {
            element: <PermissionRoute keys={["staff.edit"]} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "staff/:id/edit", ...lazyRoute(() => import("../pages/staff/StaffEdit")) }] }],
          },
          // Letters: the joining and experience letters of teachers and staff (letters.view).
          {
            element: <PermissionRoute keys={["letters.view"]} schoolWide />,
            children: [{ path: "letters", ...lazyRoute(() => import("../pages/letters/Letters")) }],
          },
          // The accountant's desk (docs/accounts.md): expenses and vendors, salary, the day book.
          { element: <PermissionRoute keys={["expenses.view", "expenses.manage"]} schoolWide />, children: [{ path: "accounts/expenses", ...lazyRoute(() => import("../pages/accounts/Expenses")) }] },
          // Events and functions (2026-12-07, docs/events.md): their money, apart from fees.
          {
            element: <PermissionRoute keys={["events.view", "events.collect", "events.manage"]} schoolWide />,
            children: [
              { path: "events", ...lazyRoute(() => import("../pages/events/Events")) },
              { path: "events/:id", ...lazyRoute(() => import("../pages/events/EventDetail")) },
            ],
          },
          { element: <PermissionRoute keys={["payroll.view", "payroll.manage"]} schoolWide />, children: [{ path: "accounts/payroll", ...lazyRoute(() => import("../pages/accounts/Payroll")) }] },
          { element: <PermissionRoute keys={["accounts.reports"]} schoolWide />, children: [{ path: "accounts/day-book", ...lazyRoute(() => import("../pages/accounts/DayBook")) }, { path: "accounts/overview", ...lazyRoute(() => import("../pages/accounts/MoneyOverview")) }] },
          // Inquiries: the families that asked about admission, and each one's talks (inquiries.view).
          {
            element: <PermissionRoute keys={["inquiries.view"]} schoolWide />,
            children: [
              { path: "inquiries", ...lazyRoute(() => import("../pages/inquiries/Inquiries")) },
              { path: "inquiries/:id", ...lazyRoute(() => import("../pages/inquiries/InquiryDetail")) },
            ],
          },
          // Students: the list, a student's page, the admission form, the bulk upload, the inactive list, what the school keeps (fixed paths before ":id").
          {
            element: <PermissionRoute keys={["students.settings"]} />,
            children: [
              { path: "school/students/export", ...lazyRoute(() => import("../pages/school/StudentExport")) },
              { ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "school/students/fields", ...lazyRoute(() => import("../pages/school/ManageFields")) }] },
            ],
          },
          {
            element: <PermissionRoute keys={["students.view"]} />,
            children: [
              { path: "school/students", ...lazyRoute(() => import("../pages/school/Students")) },
              { path: "school/students/:id", ...lazyRoute(() => import("../pages/school/StudentDetail")) },
            ],
          },
          {
            element: <PermissionRoute keys={["students.add"]} />,
            children: [
              {
                ...lazyRoute(() => import("./RunningYearRoute")),
                children: [
                  { path: "school/students/new", ...lazyRoute(() => import("../pages/school/StudentAdmit")) },
                  { path: "school/students/import", ...lazyRoute(() => import("../pages/school/StudentImport")) },
                ],
              },
            ],
          },
          {
            // The inactive students are the Inactive tab of the Students page (2026-11-22); the old address lands there.
            element: <PermissionRoute keys={["students.view"]} />,
            children: [{ path: "school/students/inactive", ...lazyRoute(() => import("../pages/school/InactiveStudents")) }],
          },
          // Student pickup: assigned staff release students; admins audit only the dated handover register.
          {
            element: <StudentPickupRoute />,
            children: [{ path: "student-pickup", ...lazyRoute(() => import("../pages/studentPickup/StudentPickup")) }],
          },
          // Transport: vehicles, drivers and attendants, routes (one row of the menu; /transport leads to the first).
          {
            element: <PermissionRoute keys={["transport.view"]} />,
            children: [
              { path: "transport", element: <Navigate to="/transport/vehicles" replace /> },
              { path: "transport/vehicles", ...lazyRoute(() => import("../pages/transport/Vehicles")) },
              { path: "transport/drivers", ...lazyRoute(() => import("../pages/transport/Drivers")) },
              { path: "transport/routes", ...lazyRoute(() => import("../pages/transport/Routes")) },
              { path: "transport/tracking", ...lazyRoute(() => import("../pages/transport/Tracking")) },
            ],
          },
          // Documents: the ID cards and the exam report cards of a class, to print (documents.view).
          {
            element: <PermissionRoute keys={["documents.view"]} />,
            children: [{ path: "documents", ...lazyRoute(() => import("../pages/documents/Documents")) }],
          },
          // Fees: each class's fee structure (one row of the menu; /fees leads to it).
          {
            element: <PermissionRoute keys={["fees.view"]} />,
            children: [
              { path: "fees", element: <Navigate to="/fees/structure" replace /> },
              { path: "fees/structure", ...lazyRoute(() => import("../pages/fees/FeeStructure")) },
            ],
          },
          // Student fees (2026-11-28): the list and one student's account; the upload of money already paid is for those who take payments.
          {
            element: <PermissionRoute keys={["fees.collect", "fees.manage"]} schoolWide />,
            children: [{ path: "fees/students", ...lazyRoute(() => import("../pages/fees/StudentFees")) }],
          },
          // One student's account is also for whoever may only look at the fees (2026-12-07: the vice principal, the director), opened from the student's page.
          {
            element: <PermissionRoute keys={["fees.view", "fees.collect", "fees.manage"]} schoolWide />,
            children: [{ path: "fees/students/:studentId", ...lazyRoute(() => import("../pages/fees/StudentAccount")) }],
          },
          {
            element: <PermissionRoute keys={["fees.collect"]} schoolWide />,
            children: [{ path: "fees/students/upload", ...lazyRoute(() => import("../pages/fees/UploadPaidFees")) }],
          },
          // Special fees (2026-12-30): what single students had of their own in the session before, kept or not; in the running year only.
          {
            element: <PermissionRoute may={mayConfirmFees} />,
            children: [{ ...lazyRoute(() => import("./RunningYearRoute")), children: [{ path: "fees/confirm", ...lazyRoute(() => import("../pages/fees/SpecialFees")) }] }],
          },
          {
            // Every class's attendance: a class teacher's attendance.view is their own class's (they take it in its work page), so it does not open these.
            element: <PermissionRoute keys={["attendance.view"]} schoolWide />,
            children: [
              { path: "attendance/students", ...lazyRoute(() => import("../pages/attendance/StudentAttendance")) },
              // The old register (a week, a month, a range), one click from the day of one class (2026-11-23).
              { path: "attendance/students/register", ...lazyRoute(() => import("../pages/attendance/StudentRegister")) },
            ],
          },
          {
            element: <PermissionRoute keys={["attendance.teachers", "attendance.markPeople"]} />,
            children: [{ path: "attendance/teachers", ...lazyRoute(() => import("../pages/attendance/TeacherAttendance")) }],
          },
          {
            // The school's attendance QR (attendance.qr).
            element: <PermissionRoute keys={["attendance.qr"]} schoolWide />,
            children: [{ path: "attendance/qr", ...lazyRoute(() => import("../pages/attendance/QrAttendance")) }],
          },
          // Attendance > Paid leave (2026-12-23): the days of leave a year the school pays.
          {
            element: <PermissionRoute keys={["attendance.paidLeave"]} schoolWide />,
            children: [{ path: "attendance/paid-leave", ...lazyRoute(() => import("../pages/attendance/PaidLeave")) }],
          },
          // Attendance > Staff: the sheet only (2026-11-26: a permission of its own).
          {
            element: <PermissionRoute keys={["attendance.staff", "attendance.markPeople"]} />,
            children: [{ path: "attendance/staff", ...lazyRoute(() => import("../pages/attendance/StaffAttendance")) }],
          },
          {
            ...lazyRoute(() => import("./SubscriberRoute")),
            children: [{ path: "subscription", ...lazyRoute(() => import("../pages/subscription/Subscription")) }],
          },
          {
            path: "super-admin",
            ...lazyRoute(() => import("./SuperAdminRoute")),
            children: [
              { path: "schools", ...lazyRoute(() => import("../pages/superAdmin/Schools")) },
              { path: "schools/:id", ...lazyRoute(() => import("../pages/superAdmin/SchoolReview")) },
              { path: "plans", ...lazyRoute(() => import("../pages/superAdmin/Plans")) },
              { path: "role-changes", ...lazyRoute(() => import("../pages/superAdmin/RoleChanges")) },
              { path: "health", ...lazyRoute(() => import("../pages/superAdmin/SchoolHealth")) },
            ],
          },
        ],
      },

      { path: "*", ...lazyRoute(() => import("../pages/NotFound")) },
    ],
  },
];

export const router = createBrowserRouter(routes);
