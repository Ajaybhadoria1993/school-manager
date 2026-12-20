/**
 * The History panel (docs/history.md): every save of a school's people is kept with who did it, their role and when, so a change can be
 * traced later ("reception ne kiya ya admin ne"). What is kept of a save is decided here.
 */

/** The name of each module of the API (/api/v1/<area>/...) as the panel shows it. */
export const AREA_LABELS: Readonly<Record<string, string>> = {
  academics: "Classes & sections",
  students: "Students",
  "student-pickup": "Student pickup",
  subjects: "Subjects",
  staff: "Teachers & staff",
  timetable: "Timetable",
  classroom: "Diary, attendance & leave",
  attendance: "Attendance",
  exams: "Test & Exam",
  documents: "Documents",
  parent: "Parent app",
  transport: "Transport",
  fees: "Fees",
  expenses: "Expenses",
  "school-events": "Events",
  payroll: "Payroll",
  accounts: "Accounts",
  inquiries: "Inquiries",
  requests: "Requests",
  permissions: "Permissions",
  profile: "Own profile",
  "role-change": "Role change request",
  subscription: "Subscription",
  letters: "Letters",
  onboarding: "School setup",
  tenants: "School",
};

/** Never kept at all: passwords and codes, and pictures and files (only that they were sent). */
export const SECRET_KEY = /pass(word)?|token|otp|secret|hash$|^code$|^pin$|signature/i;
export const FILE_KEY = /photo|image|picture|file|base64|dataurl|logo|^data$/i;
/** Kept as "(hidden)": the key says something changed, the value is nobody's business in a log. */
export const HIDDEN_KEY = /aadhaar|account(number|no)?$|ifsc|pan(number)?$|upi/i;

export const MAX_FIELDS = 20;
export const MAX_VALUE = 120;
export const MAX_RECORD_IDS = 50;
export const PAGE_SIZE = 30;
