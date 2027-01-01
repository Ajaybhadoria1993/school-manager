/**
 * The features the super admin can switch off for a school (docs/feature-switches.md). Every feature is on until it is switched off: the
 * school's record keeps only the keys that are off. The web and the staff app grey out what is off; in the parent app only Chat goes.
 *
 * Always on, so not listed: sign-in, dashboard, settings, subscription, permissions, and the records everything else stands on (students,
 * teachers, staff, classes, academic years).
 */

export const FEATURE_GROUPS = ["Uploads and messages", "Attendance", "Transport", "Academics", "Money", "Office"] as const;
export type FeatureGroup = (typeof FEATURE_GROUPS)[number];

export const FEATURES = [
  { key: "photoUpload", group: "Uploads and messages", label: "Photo and image upload", hint: "Student, teacher and staff photos, school logo, homework and syllabus photos, pickup photo, scan from phone." },
  { key: "documentUpload", group: "Uploads and messages", label: "Document and resume upload", hint: "Joining documents, student documents and resumes." },
  { key: "whatsapp", group: "Uploads and messages", label: "WhatsApp messages", hint: "Fee receipts and reminders, the staff attendance report and every WhatsApp button. The parent app's sign-in code still goes." },
  { key: "chat", group: "Uploads and messages", label: "Chat", hint: "Messages between the people of the school, and with parents in their app." },

  { key: "studentAttendance", group: "Attendance", label: "Student attendance", hint: "Taking and viewing the attendance of classes." },
  { key: "teacherAttendance", group: "Attendance", label: "Teacher attendance", hint: "Teachers marking themselves present, and their sheets." },
  { key: "staffAttendance", group: "Attendance", label: "Staff attendance", hint: "Staff marking themselves present, and their sheets." },
  { key: "qrAttendance", group: "Attendance", label: "QR scan attendance", hint: "The school's QR code and scanning it. When off, the I am present button is used." },
  { key: "leave", group: "Attendance", label: "Leave and arrangements", hint: "Leave of students, teachers and staff, and arrangement periods." },
  { key: "studentPickup", group: "Attendance", label: "Student pickup", hint: "Handing a student over at the gate." },

  { key: "transport", group: "Transport", label: "Transport", hint: "Vehicles, drivers, routes, live tracking and My bus." },
  { key: "busTracking", group: "Transport", label: "Live bus tracking", hint: "Drivers sharing their location and the live map." },

  { key: "timetable", group: "Academics", label: "Timetable", hint: "School timings, class and teacher timetables." },
  { key: "classwork", group: "Academics", label: "Class work and homework", hint: "The class diary teachers write." },
  { key: "classTests", group: "Academics", label: "Class tests", hint: "Tests of a class and their marks." },
  { key: "exams", group: "Academics", label: "Exams and results", hint: "Exams, exam timetable, marks and results." },
  { key: "teacherReport", group: "Academics", label: "Teacher daily report", hint: "Teaching progress, targets and the daily report." },
  { key: "calendar", group: "Academics", label: "Calendar", hint: "Holidays and events of the year." },

  { key: "fees", group: "Money", label: "Fees", hint: "Fee structure, student fees and collection." },
  { key: "expenses", group: "Money", label: "Expenses", hint: "What the school spends, and vendors." },
  { key: "payroll", group: "Money", label: "Payroll and salary", hint: "Salary slips and payment, and My salary." },
  { key: "dayBook", group: "Money", label: "Day book", hint: "The day's money in and out." },
  { key: "events", group: "Money", label: "Events and functions", hint: "Events and the money each asks." },

  { key: "inquiries", group: "Office", label: "Inquiries", hint: "Admission inquiries." },
  { key: "letters", group: "Office", label: "Letters", hint: "Joining and experience letters." },
  { key: "documents", group: "Office", label: "Documents", hint: "ID cards, report cards, admit cards and certificates." },
  { key: "requests", group: "Office", label: "Change requests", hint: "Asking the school admin to change what is locked." },
  { key: "promotion", group: "Office", label: "Promotion", hint: "Moving students to the next class." },
  { key: "loginActivity", group: "Office", label: "Login activity", hint: "When teachers and staff signed in." },
] as const satisfies readonly { key: string; group: FeatureGroup; label: string; hint: string }[];

export type FeatureKey = (typeof FEATURES)[number]["key"];
export const FEATURE_KEYS = FEATURES.map((f) => f.key) as [FeatureKey, ...FeatureKey[]];

interface Rule {
  features: FeatureKey[];
  /** The address after /api/v1. */
  path: RegExp;
  /** Only these methods are refused; all when missing. */
  methods?: string[];
  /** Reads that stay open so a screen can still draw the greyed control. */
  reads?: RegExp;
  /** Stays open whatever the method. */
  stays?: RegExp;
}

/** Every method that changes something: removing a photo or a document goes by the same switch as adding it. */
const WRITE = ["PUT", "POST", "PATCH", "DELETE"];
/** A rule for an address and everything under it. Express ignores letter case and a last slash, so these do too. */
const under = (prefix: string): RegExp => new RegExp(`^${prefix}(/|$)`, "i");

const RULES: Rule[] = [
  { features: ["photoUpload"], methods: WRITE, path: /^\/(documents\/students\/[^/]+\/(parents\/[^/]+\/)?photo|staff\/(teachers|members)\/[^/]+\/photo|profile\/photo|onboarding\/logo)\/?$/i },
  { features: ["photoUpload"], methods: ["POST"], path: /^\/phone-uploads\/?$/i },
  {
    features: ["documentUpload"],
    methods: WRITE,
    path: /^\/(students\/[^/]+\/files\/[^/]+|staff\/(teachers|members)\/[^/]+\/documents\/[^/]+|staff\/teachers\/[^/]+\/resume|profile\/resume|profile\/documents\/[^/]+|inquiries\/people\/[^/]+\/resume)\/?$/i,
  },
  { features: ["whatsapp"], methods: WRITE, path: under("/whatsapp") },
  { features: ["chat"], path: under("/chat") },

  { features: ["studentAttendance"], path: under("/(attendance/students|classroom/attendance|classroom/my-class/attendance|classroom/my-class/register)") },
  { features: ["teacherAttendance"], path: under("/(attendance/teachers|classroom/my-class/teachers-attendance)"), reads: /^\/attendance\/teachers\/me(\/month)?\/?$/i },
  { features: ["staffAttendance"], path: under("/attendance/staff"), reads: /^\/attendance\/staff\/me(\/month)?\/?$/i },
  { features: ["qrAttendance"], path: under("/attendance/qr") },
  { features: ["leave"], path: under("/(attendance/leaves|classroom/leaves|timetable/arrangements)") },
  { features: ["studentPickup"], path: under("/student-pickup") },

  // My bus stays readable: the menu asks it whether the person has a bus. Ending a trip that is already running stays open too.
  { features: ["transport"], path: under("/transport"), reads: /^\/transport\/(my-bus|my-trip)\/?$/i, stays: /^\/transport\/my-trip\/end\/?$/i },
  { features: ["busTracking"], path: under("/transport/(tracking|my-trip|vehicles/[^/]+/tracking-key)"), reads: /^\/transport\/my-trip\/?$/i, stays: /^\/transport\/my-trip\/end\/?$/i },

  { features: ["timetable"], path: under("/timetable") },
  { features: ["classwork"], path: under("/classroom/(diary|syllabus)") },
  { features: ["classTests"], path: under("/classroom/tests") },
  { features: ["exams"], path: under("/exams") },
  { features: ["teacherReport"], path: under("/classroom/(progress|targets|day-diary|reminder)") },
  { features: ["calendar"], path: under("/classroom/calendar") },

  { features: ["fees"], path: under("/fees") },
  { features: ["expenses"], path: under("/expenses") },
  { features: ["payroll"], path: under("/payroll") },
  { features: ["dayBook"], path: under("/accounts/(day-book|day-book\\.pdf|summary)") },
  { features: ["events"], path: under("/school-events") },

  { features: ["inquiries"], path: under("/inquiries") },
  { features: ["letters"], path: under("/letters") },
  // A student's photo lives under /documents but belongs to the photo switch, not to this one.
  { features: ["documents"], path: under("/documents"), stays: /^\/documents\/students\/[^/]+\/photo\/?$/i },
  { features: ["requests"], path: under("/requests"), reads: /^\/requests\/(mine|settings)\/?$/i },
  { features: ["promotion"], path: under("/students/promotions") },
  // The ping that records the time stays; reading the report is what goes.
  { features: ["loginActivity"], methods: ["GET"], path: under("/login-activity") },
];

/** The features a request needs, by its method and its address after /api/v1. */
export function featuresNeeded(method: string, path: string): FeatureKey[] {
  const verb = method === "HEAD" ? "GET" : method.toUpperCase();
  return RULES.filter(
    (rule) => (!rule.methods || rule.methods.includes(verb)) && rule.path.test(path) && !rule.stays?.test(path) && !(verb === "GET" && rule.reads?.test(path))
  ).flatMap((rule) => rule.features);
}
