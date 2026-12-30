import type { HistoryScope } from "../types";

/**
 * Which saves the History panel shows on the page that is open (docs/history.md). A page about one record (a student, a teacher, a class)
 * shows everything that touched that record, whatever the module; a list page shows its modules; any other page the whole school.
 * The areas are the first part of the API address (/api/v1/<area>/...), as in realtime/liveData.ts. The longer address is checked first.
 */
const PAGES: readonly [prefix: string, label: string, areas: readonly string[]][] = [
  ["/school/students", "Students", ["students", "documents"]],
  ["/school/promotion", "Promotion", ["students"]],
  ["/school/teachers", "Teachers", ["staff"]],
  ["/teachers", "Teachers", ["staff"]],
  ["/staff", "Staff", ["staff"]],
  ["/school-class", "Classes & sections", ["academics", "students"]],
  ["/school/classes", "Classes & sections", ["academics"]],
  ["/school/academic-years", "Academic years", ["academics"]],
  ["/school/timetable", "Timetable", ["timetable", "subjects"]],
  ["/school/timings", "School timings", ["timetable"]],
  ["/school/teacher-timetable", "Timetable", ["timetable"]],
  ["/school/arrangements", "Arrangements", ["timetable"]],
  ["/school/exam-timetable", "Test & Exam", ["exams"]],
  ["/school/exams", "Test & Exam", ["exams"]],
  ["/school/results", "Results", ["exams"]],
  ["/school/class-tests", "Class tests", ["classroom"]],
  ["/class-tests", "Class tests", ["classroom"]],
  ["/attendance", "Attendance", ["attendance", "classroom"]],
  ["/class-attendance", "Attendance", ["attendance", "classroom"]],
  ["/class-diary", "Diary", ["classroom"]],
  ["/my-syllabus", "Syllabus & Target", ["classroom"]],
  ["/class-work", "Class work", ["classroom", "exams"]],
  ["/class-timetable", "Timetable", ["timetable"]],
  ["/my-class", "My class", ["classroom", "attendance"]],
  ["/leaves", "Leave", ["classroom", "attendance"]],
  ["/calendar", "Calendar", ["classroom"]],
  ["/teacher-activity", "Teacher daily report", ["classroom"]],
  ["/fees", "Fees", ["fees"]],
  ["/accounts/expenses", "Expenses", ["expenses"]],
  ["/accounts/payroll", "Payroll", ["payroll"]],
  ["/accounts/day-book", "Day book", ["fees", "expenses", "payroll", "school-events", "accounts"]],
  ["/accounts/overview", "Money overview", ["fees", "expenses", "payroll", "school-events", "accounts"]],
  ["/events", "Events", ["school-events"]],
  ["/inquiries", "Inquiries", ["inquiries"]],
  ["/documents", "Documents", ["documents"]],
  ["/letters", "Letters", ["letters"]],
  ["/transport", "Transport", ["transport"]],
  ["/permissions", "Permissions", ["permissions"]],
  ["/student-pickup", "Student pickup", ["student-pickup"]],
];

/** A page about one record: "This student". */
const ONE: Readonly<Record<string, string>> = {
  Students: "student",
  Fees: "student",
  Teachers: "teacher",
  Staff: "staff member",
  "Classes & sections": "class",
  "Class work": "class",
  Timetable: "class",
  "Test & Exam": "exam",
  "Class tests": "test",
  Events: "event",
  "Admission inquiries": "inquiry",
};

const ID = /\b[a-f\d]{24}\b/i;
const WHOLE_SCHOOL: HistoryScope = { label: "Whole school" };

export function historyScopeOf(pathname: string): HistoryScope {
  const path = pathname.replace(/\/+$/, "") || "/";
  const page = [...PAGES].sort((a, b) => b[0].length - a[0].length).find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  if (!page) return WHOLE_SCHOOL;
  const record = ID.exec(path)?.[0];
  if (record) return { label: `This ${ONE[page[1]] ?? "record"}`, record };
  return { label: page[1], areas: [...page[2]] };
}

/** "firstName" → "First name"; "address › city" → "Address › city". */
export function fieldLabel(key: string): string {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
