import { Router } from "express";
import authRoutes from "../main/auth/routes/v1/auth.routes";
import tenantRoutes from "../main/tenants/routes/v1/tenants.routes";
import onboardingRoutes from "../main/onboarding/routes/v1/onboarding.routes";
import academicsRoutes from "../main/academics/routes/v1/academics.routes";
import studentsRoutes from "../main/students/routes/v1/students.routes";
import subjectsRoutes from "../main/subjects/routes/v1/subjects.routes";
import staffRoutes from "../main/staff/routes/v1/staff.routes";
import timetableRoutes from "../main/timetable/routes/v1/timetable.routes";
import documentsRoutes from "../main/documents/routes/v1/documents.routes";
import parentRoutes from "../main/parents/routes/v1/parents.routes";
import parentAuthRoutes from "../main/parents/routes/v1/parentAuth.routes";
import classroomRoutes from "../main/classroom/routes/v1/classroom.routes";
import notificationRoutes from "../main/notifications/routes/v1/notifications.routes";
import examRoutes from "../main/exams/routes/v1/exams.routes";
import attendanceRoutes from "../main/attendance/routes/v1/attendance.routes";
import dashboardRoutes from "../main/dashboard/routes/v1/dashboard.routes";
import transportRoutes from "../main/transport/routes/v1/transport.routes";
import accountsRoutes from "../main/accounts/routes/v1/accounts.routes";
import sharedRoutes from "../main/accounts/routes/v1/shared.routes";
import expensesRoutes from "../main/expenses/routes/v1/expenses.routes";
import payrollRoutes from "../main/payroll/routes/v1/payroll.routes";
import schoolEventsRoutes from "../main/schoolEvents/routes/v1/schoolEvents.routes";
import feesRoutes from "../main/fees/routes/v1/fees.routes";
import permissionRoutes from "../main/permissions/routes/v1/permissions.routes";
import publicRoutes from "../main/tenants/routes/v1/public.routes";
import profileRoutes from "../main/profile/routes/v1/profile.routes";
import inquiriesRoutes from "../main/inquiries/routes/v1/inquiries.routes";
import requestsRoutes from "../main/requests/routes/v1/requests.routes";
import roleChangeRoutes from "../main/roleChange/routes/v1/roleChange.routes";
import lettersRoutes from "../main/letters/routes/v1/letters.routes";
import studentPickupRoutes from "../main/studentPickup/routes/v1/studentPickup.routes";
import chatRoutes from "../main/chat/routes/v1/chat.routes";
import phoneUploadRoutes from "../main/phoneUpload/routes/v1/phoneUpload.routes";
import monitoringRoutes from "../main/monitoring/routes/v1/monitoring.routes";
import plansRoutes from "../main/subscription/routes/v1/plans.routes";
import subscriptionRoutes from "../main/subscription/routes/v1/subscription.routes";
import historyRoutes from "../main/history/routes/v1/history.routes";
import loginActivityRoutes from "../main/loginActivity/routes/v1/loginActivity.routes";
import whatsappRoutes from "../main/whatsapp/routes/v1/whatsapp.routes";

// One line per feature module. Add new modules here as they are built.
const router = Router();

router.use("/auth", authRoutes);
router.use("/tenants", tenantRoutes);
router.use("/onboarding", onboardingRoutes);
router.use("/academics", academicsRoutes);
router.use("/students", studentsRoutes);
router.use("/student-pickup", studentPickupRoutes);
router.use("/subjects", subjectsRoutes);
router.use("/staff", staffRoutes);
router.use("/timetable", timetableRoutes);
// The parent app's sign-in: mobile number and a WhatsApp code (docs/parent-app-login.md).
router.use("/parent-auth", parentAuthRoutes);
// A signed-in parent's own reads: their children, a child's record and published timetable.
router.use("/parent", parentRoutes);
// The daily flow of parents and teachers: calendar, leave, attendance, diary, tests (docs/parent-teacher-flow.md).
router.use("/classroom", classroomRoutes);
// The signed-in person's bell; new ones also come live on the socket (docs/notifications.md).
router.use("/notifications", notificationRoutes);
// One to one messages between the people of a school (docs/chat.md).
router.use("/chat", chatRoutes);
// Test & Exam (Manage school): exams and tests of the year, and what each class writes on which day.
router.use("/exams", examRoutes);
// Attendance for the people who run the school (students of any class, teachers) and a teacher's own mark.
router.use("/attendance", attendanceRoutes);
// The school home page's numbers (students, teachers, today's attendance, what needs attention) in one answer.
router.use("/dashboard", dashboardRoutes);
// Transport: the school's vehicles, drivers and attendants, and routes with their stops.
router.use("/transport", transportRoutes);
// The ID card and the exam report card of a student, and the student's photo (2026-11-19).
router.use("/documents", documentsRoutes);
// The joining and experience letters of teachers and staff, and each person's own (docs/letters.md).
router.use("/letters", lettersRoutes);
// Admission inquiries: what a parent asks, kept so the school can ring back (docs/inquiries.md).
router.use("/inquiries", inquiriesRoutes);
// Asking the school admin to change what is locked once given: a document, a resume, a CW/HW photo, marks (docs/requests.md).
router.use("/requests", requestsRoutes);
// The main admin's own post: asked here, approved by the platform team.
router.use("/role-change", roleChangeRoutes);
// Fees: each class's fee structure for a session and the discount for paying the year at once.
router.use("/fees", feesRoutes);
// What the school spends, and its vendors (docs/accounts.md).
router.use("/expenses", expensesRoutes);
// The salary of teachers and staff: structures, the month's slips, payment (docs/accounts.md).
router.use("/payroll", payrollRoutes);
// Events and functions and the money each asks, apart from fees (docs/events.md).
router.use("/school-events", schoolEventsRoutes);
// The accountant's desk: salary, expenses, the day book, and the papers (receipts, slips, vouchers) as PDF (docs/accounts.md).
router.use("/accounts", accountsRoutes);
// A paper opened from the link the school sent (no sign-in).
router.use("/shared", sharedRoutes);
// What each kind of person of the school (Receptionist, Teacher, Parent...) may do: the Permissions page.
router.use("/permissions", permissionRoutes);
// What a school pays for the software: the super admin's price list, and the school's own subscription (docs/subscription.md).
router.use("/plans", plansRoutes);
router.use("/subscription", subscriptionRoutes);
// The super admin's School health: each school's people and counts, and the failures kept for it (docs/school-health.md).
router.use("/monitoring", monitoringRoutes);
// The signed-in person's own details and photo (Settings > Personal details).
router.use("/profile", profileRoutes);
// Who changed what and when: the History panel of every page (docs/history.md).
router.use("/history", historyRoutes);

// When teachers and staff signed in and how long they used the software (docs/login-activity.md).
router.use("/login-activity", loginActivityRoutes);
// WhatsApp messages to parents: the school's on/off switch, once the super admin gave the feature (docs/whatsapp.md).
router.use("/whatsapp", whatsappRoutes);
// What needs no sign-in: a school's logo, for an image tag.
router.use("/public", publicRoutes);

// "Scan from phone": a QR code on the computer, the picture sent from the phone (docs/diary-photos.md).
router.use("/phone-uploads", phoneUploadRoutes);

export default router;
