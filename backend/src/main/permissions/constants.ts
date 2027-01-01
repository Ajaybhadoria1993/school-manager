import { STAFF_MEMBER_ROLES } from "../staff/constants";

/**
 * What a person of the school may do, decided by the school (2026-11-10, the Permissions page). The school admin and the principal can do
 * everything; every other kind of login has a list of these permissions, chosen with checkboxes for the KIND of person (Receptionist,
 * Accountant, Teacher, Parent, Librarian...), not one by one.
 *
 * A key is "<what>.<action>". `for` says which kinds of person it can be given to: a `staff` member (the school's pages), a `teacher` (their
 * own classes and subjects), a `class_teacher` (what only the class teacher does, in their own class: 2026-11-26), a `parent` (their own
 * children). Only what has a page for that person is offered: more are added with their pages.
 */
export type ProfileKind = "staff" | "teacher" | "class_teacher" | "parent";
export interface PermissionDef {
  key: string;
  label: string;
  for: readonly ProfileKind[];
}
export interface PermissionGroup {
  key: string;
  label: string;
  items: readonly PermissionDef[];
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  { key: "dashboard", label: "Dashboard", items: [{ key: "dashboard.view", label: "See the dashboard", for: ["staff"] }] },
  {
    key: "students",
    label: "Students",
    items: [
      { key: "students.view", label: "See students and their details", for: ["staff"] },
      { key: "students.add", label: "Add students, one by one or with Bulk upload", for: ["staff"] },
      { key: "students.edit", label: "Change a student's details, class and roll number", for: ["staff"] },
      { key: "students.status", label: "Make students inactive or active, and transfer them out", for: ["staff"] },
      { key: "students.export", label: "Export students to Excel", for: ["staff"] },
      { key: "students.settings", label: "Choose what Add student asks and the Excel's columns", for: ["staff"] },
      { key: "feedback.view", label: "Read what teachers wrote about children (Feedback Inbox)", for: ["staff"] },
    ],
  },
  {
    key: "teachers",
    label: "Teachers",
    items: [
      { key: "teachers.view", label: "See the teachers and their pages", for: ["staff"] },
      { key: "teachers.add", label: "Add teachers, one by one or with Bulk upload", for: ["staff"] },
      { key: "teachers.edit", label: "Change a teacher's details, classes and login, and mark them as left or bring them back", for: ["staff"] },
      { key: "teachers.export", label: "Export teachers to Excel", for: ["staff"] },
      { key: "teachers.settings", label: "Choose the extra fields the school keeps for its teachers", for: ["staff"] },
    ],
  },
  {
    key: "staff",
    label: "Staff",
    items: [
      { key: "staff.view", label: "See the staff", for: ["staff"] },
      { key: "staff.add", label: "Add staff, with their login", for: ["staff"] },
      { key: "staff.edit", label: "Change a staff member's details and login", for: ["staff"] },
      { key: "staff.status", label: "Make staff inactive or active, and remove those with no login", for: ["staff"] },
      { key: "staff.teaching", label: "Make one of the staff a teacher, or stop them teaching", for: ["staff"] },
      { key: "staff.settings", label: "Choose the extra fields the school keeps for its staff", for: ["staff"] },
      { key: "logins.reset", label: "Reset a teacher's or staff member's login to a new email", for: ["staff"] },
      { key: "loginactivity.view", label: "See who signed in, and how long they used the software (Login activity)", for: ["staff"] },
    ],
  },
  {
    // Admission inquiries (2026-12-06, docs/inquiries.md): what a parent says when they come or call to ask about admission, kept so the school can ring back.
    key: "inquiries",
    label: "Inquiries",
    items: [
      { key: "inquiries.view", label: "See the inquiries: families, teachers, staff and others who came", for: ["staff"] },
      { key: "inquiries.manage", label: "Write an inquiry, change it, add its follow-ups and resume", for: ["staff"] },
    ],
  },
  // In the order of the menu (2026-11-26, user: "jitne bhi features hain sab yahan ho, clearly samajh aaye kis role ko kya de raha hoon").
  {
    key: "attendance",
    label: "Attendance",
    items: [
      // A class teacher: their own class's (and a class they were given for a day its class teacher is away). The staff: every class's.
      { key: "attendance.view", label: "See students' attendance", for: ["staff", "class_teacher"] },
      // Only a class teacher takes attendance (2026-11-17): the school and its staff look, so this is offered to the class teacher only.
      { key: "attendance.mark", label: "Take and correct students' attendance", for: ["class_teacher"] },
      { key: "attendance.teachers", label: "See teachers' attendance", for: ["staff"] },
      // Attendance > Staff (2026-11-26): the sheet; a staff member marks their own day from their login.
      { key: "attendance.staff", label: "See the staff's attendance", for: ["staff"] },
      // For one who did not scan or mark in the app (2026-12-26, the owner: "jis role ko m dunga wo attendance lga legi, teacher staff dono ki"):
      // P, L, H, A, Lv on the Teacher and Staff sheets. A day the person marked themselves stays theirs.
      { key: "attendance.markPeople", label: "Mark teachers' and staff's attendance for those who did not scan", for: ["staff"] },
      // Attendance > QR code: the school's QR that teachers and staff scan when they come and leave (2026-12-05).
      { key: "attendance.qr", label: "See, print and make the attendance QR code", for: ["staff"] },
      // Attendance > Paid leave (2026-12-23): the days of leave a year the school pays for its teachers and its staff.
      { key: "attendance.paidLeave", label: "Set how many days of leave a year are paid for teachers and staff", for: ["staff"] },
    ],
  },
  {
    key: "pickup",
    label: "Student pickup",
    items: [
      { key: "pickup.view", label: "See students waiting for pickup", for: ["staff"] },
      { key: "pickup.release", label: "Record when a student is collected", for: ["staff"] },
      { key: "pickup.register", label: "See the student pickup register", for: ["staff"] },
    ],
  },
  {
    key: "leaves",
    label: "Students' leave (sent by parents)",
    items: [
      { key: "leaves.view", label: "See the leave parents ask for their children", for: ["staff", "class_teacher"] },
      { key: "leaves.decide", label: "Approve or reject it", for: ["staff", "class_teacher"] },
    ],
  },
  {
    // Leave > Teachers and Staff (2026-11-26; one Leave page since 2026-12-30): what the teachers and the staff ask from their own login.
    key: "staffleaves",
    label: "Teachers' and staff leave",
    items: [
      { key: "staffleaves.view", label: "See the leave teachers and staff ask for", for: ["staff"] },
      { key: "staffleaves.decide", label: "Approve or reject it (never their own)", for: ["staff"] },
    ],
  },
  {
    key: "classwork",
    label: "Diary, homework and tests",
    items: [
      { key: "classwork.view", label: "See the diary, homework, tests and marks", for: ["teacher"] },
      { key: "classwork.manage", label: "Write the diary and homework, make tests and enter their marks", for: ["teacher"] },
      // Teacher Daily Report (docs/teaching-progress.md): a teacher has their own day with classwork.view; this is every teacher's.
      { key: "progress.view", label: "See the Teacher Daily Report: what every teacher taught and the homework", for: ["staff"] },
      { key: "progress.manage", label: "Set the daily reminder to teachers who have not written their diary", for: ["staff"] },
      { key: "classtests.view", label: "See every class's class tests and their marks", for: ["staff"] },
    ],
  },
  {
    key: "exams",
    label: "Test & Exam",
    items: [
      { key: "exams.view", label: "See their classes' exams and exam days", for: ["teacher"] },
      { key: "exams.marks", label: "Enter exam marks", for: ["teacher"] },
      { key: "exams.manage", label: "Make and change the school's exams, their papers, marks and results", for: ["staff"] },
      { key: "exams.release", label: "Check results and send them to the parent app (sees the fees due)", for: ["staff"] },
    ],
  },
  {
    key: "timetable",
    label: "Timetable and arrangements",
    items: [
      { key: "timetable.view", label: "See timetables", for: ["teacher"] },
      { key: "timetable.edit", label: "Make and change the school timings, teacher timings, special days, class timetables and subjects, and put in a substitute for a teacher who is away", for: ["staff"] },
    ],
  },
  {
    key: "school",
    label: "Classes and the school year",
    items: [
      { key: "classes.view", label: "See classes, sections and their students", for: ["staff"] },
      { key: "classes.manage", label: "Make and change classes, sections and departments", for: ["staff"] },
      { key: "years.manage", label: "See the running and next academic year (a new year starts by itself)", for: ["staff"] },
      { key: "promotion.manage", label: "Prepare the promotion list", for: ["staff"] },
      { key: "promotion.approve", label: "Approve or reject the promotion list", for: ["staff"] },
      { key: "school.settings", label: "Change the school's details and logo, and its WhatsApp messages", for: ["staff"] },
    ],
  },
  {
    // Change requests (docs/requests.md). The principal follows the Requests page's own switch instead.
    key: "requests",
    label: "Requests",
    items: [{ key: "requests.decide", label: "Accept or reject requests to change a document, photo or marks", for: ["staff"] }],
  },
  {
    key: "transport",
    label: "Transport",
    items: [
      { key: "transport.view", label: "See the vehicles, drivers and routes", for: ["staff"] },
      { key: "transport.manage", label: "Add and change vehicles, drivers and routes, and who rides each route", for: ["staff"] },
    ],
  },
  {
    key: "fees",
    label: "Fees",
    items: [
      { key: "fees.view", label: "See each class's fee structure and each student's fees (only to look)", for: ["staff"] },
      { key: "fees.collect", label: "See students' fees, take payments, give receipts and upload paid fees", for: ["staff"] },
      { key: "fees.manage", label: "Change fees: the class fees, a student's own fees and discount, cancel receipts", for: ["staff"] },
      { key: "fees.backdate", label: "Enter a payment or refund with an earlier date", for: ["staff"] },
    ],
  },
  {
    // The accountant's desk (2026-12-07): the school's money other than fees. docs/accounts.md. A person reads their own salary slips without a permission.
    key: "accounts",
    label: "Accounts, expenses and salary",
    items: [
      { key: "accounts.reports", label: "See the day book, the money reports and the late fees", for: ["staff"] },
      { key: "expenses.view", label: "See the school's expenses and vendors", for: ["staff"] },
      { key: "expenses.manage", label: "Add expenses and vendors, and cancel an expense", for: ["staff"] },
      { key: "payroll.view", label: "See the salary of teachers and staff, and their salary slips", for: ["staff"] },
      { key: "payroll.manage", label: "Set salaries, make the month's payroll and mark it paid", for: ["staff"] },
      { key: "payroll.undo", label: "Undo a paid salary even after 24 hours", for: ["staff"] },
    ],
  },
  {
    // Events and functions (2026-12-07, docs/events.md): their money is the event's, never Fees'.
    key: "events",
    label: "Events and functions",
    items: [
      { key: "events.view", label: "See the events and functions, and who paid for them", for: ["staff"] },
      { key: "events.collect", label: "Take the money of an event, give its receipt, and note who takes part", for: ["staff"] },
      { key: "events.manage", label: "Add and change events, and cancel an event's receipt", for: ["staff"] },
    ],
  },
  {
    key: "documents",
    label: "Documents",
    items: [
      { key: "documents.view", label: "See and print ID cards, report cards, admit cards and certificates", for: ["staff"] },
      { key: "documents.manage", label: "Write report card remarks, issue and cancel certificates, set the grading", for: ["staff"] },
    ],
  },
  {
    // Joining and experience letters of teachers and staff (docs/letters.md). A person reads their own without a permission.
    key: "letters",
    label: "Letters",
    items: [
      { key: "letters.view", label: "See and download the joining and experience letters of teachers and staff", for: ["staff"] },
      { key: "letters.manage", label: "Make and cancel letters, and change their templates", for: ["staff"] },
    ],
  },
  {
    key: "calendar",
    label: "Calendar",
    items: [
      { key: "calendar.view", label: "See the calendar", for: ["staff", "teacher", "parent"] },
      { key: "calendar.manage", label: "Add and change holidays and events", for: ["staff"] },
    ],
  },
  {
    // The History panel of every page (2026-12-08, docs/history.md): who changed what and when. The school admin and the principal always.
    key: "history",
    label: "Change history",
    items: [{ key: "history.view", label: "See who added or changed what, and when (the History button of every page)", for: ["staff"] }],
  },
  {
    key: "child",
    label: "Their child",
    items: [
      { key: "child.attendance", label: "See their child's attendance", for: ["parent"] },
      { key: "child.timetable", label: "See their child's timetable", for: ["parent"] },
      { key: "child.exams", label: "See their child's exams and results", for: ["parent"] },
      { key: "child.diary", label: "See their child's diary, homework and tests", for: ["parent"] },
      { key: "child.leave", label: "Send leave requests and see them", for: ["parent"] },
      { key: "child.transport", label: "See their child's school bus: route, stop, driver and where it is now", for: ["parent"] },
      { key: "child.documents", label: "See and print their child's ID card and exam report card", for: ["parent"] },
      { key: "child.fees", label: "See their child's fees and receipts", for: ["parent"] },
    ],
  },
];

export const PERMISSIONS: readonly PermissionDef[] = PERMISSION_GROUPS.flatMap((g) => g.items);
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((p) => p.key);

/** A permission that needs another to make sense (a person who adds students must see them): ticking one ticks the other, and the server adds it. */
export const IMPLIES: Readonly<Record<string, string>> = {
  "students.add": "students.view",
  "students.edit": "students.view",
  "students.status": "students.view",
  "students.export": "students.view",
  "attendance.mark": "attendance.view",
  "attendance.markPeople": "attendance.teachers",
  "leaves.decide": "leaves.view",
  "progress.manage": "progress.view",
  "classwork.manage": "classwork.view",
  "exams.marks": "exams.view",
  "exams.release": "exams.manage",
  "calendar.manage": "calendar.view",
  "students.settings": "students.view",
  "pickup.release": "pickup.view",
  "promotion.manage": "students.view",
  "teachers.add": "teachers.view",
  "teachers.edit": "teachers.view",
  "teachers.export": "teachers.view",
  "teachers.settings": "teachers.view",
  "staff.add": "staff.view",
  "staff.edit": "staff.view",
  "staff.status": "staff.edit",
  "staff.teaching": "staff.edit",
  "staff.settings": "staff.view",
  "classes.manage": "classes.view",
  "years.manage": "classes.view",
  "transport.manage": "transport.view",
  "fees.collect": "fees.view",
  "fees.manage": "fees.view",
  "expenses.manage": "expenses.view",
  "payroll.manage": "payroll.view",
  "events.collect": "events.view",
  "events.manage": "events.view",
  "documents.manage": "documents.view",
  "letters.manage": "letters.view",
  "staffleaves.decide": "staffleaves.view",
  "inquiries.manage": "inquiries.view",
  "promotion.approve": "promotion.manage",
  "payroll.undo": "payroll.manage",
  "fees.backdate": "fees.collect",
};

/**
 * The school's subscription (what it pays for the software). Not a box of any kind of person: the school admin always, and a leader the box was
 * ticked for (StaffMember.canSubscribe). Their session says so with this key.
 */
export const SUBSCRIPTION_KEY = "subscription.manage";

/**
 * Confirming the fees that came into a new session for single students. Not a box of any kind of person either: the school admin always, and the
 * people the admin chose by name on that page (FeeReminder.confirmBy), so one teacher can have it without every teacher. Said in the session.
 */
export const CONFIRM_FEES_KEY = "fees.confirm";

/** The people who can do everything: no checkbox for them. */
export const FULL_ACCESS_ROLES: readonly string[] = ["school_admin", "principal"];

/**
 * The kinds of person a school sets permissions for: a teacher, a class teacher, a parent, and each kind of staff (Receptionist, Accountant,
 * Librarian...). The principal is not one (they run the school with the admin). "Other" stands for every role the school wrote itself.
 * A class teacher is not a login of its own: a teacher's login has the Teacher list and the Class teacher list together, and what is on the
 * class teacher's list works only in the class they are the class teacher of (the services check it: classroom/services/access.ts).
 */
export interface ProfileDef {
  key: string;
  label: string;
  kind: ProfileKind;
}
export const PROFILES: readonly ProfileDef[] = [
  { key: "teacher", label: "Teacher", kind: "teacher" },
  { key: "class_teacher", label: "Class teacher", kind: "class_teacher" },
  // The same boxes for the two posts of a Pre-Primary class (2026-12-03), each working only in that class (permissions/services/classPosts.ts).
  { key: "mother_teacher", label: "Mother teacher", kind: "class_teacher" },
  { key: "helper_teacher", label: "Helper teacher", kind: "class_teacher" },
  { key: "parent", label: "Parent", kind: "parent" },
  ...STAFF_MEMBER_ROLES.filter((r) => !["owner", "chairman", "director", "principal"].includes(r.key)).map((r) => ({ key: r.key, label: r.key === "other" ? "Other roles" : r.label, kind: "staff" as const })),
];
export const PROFILE_KEYS: readonly string[] = PROFILES.map((p) => p.key);

/**
 * A role the school named itself (Staff > Add staff > Other: "Sports coach", "Gardener") is a kind of its own (2026-11-26, user: "Other ka bhi
 * option rakho, jo other role rahe use bhi permission de sakein"): its key is "other:" and the name, written once however it was typed. Until the
 * school chooses for it, it follows "Other roles" (the list of every named role without one of its own).
 */
export const NAMED_ROLE_PREFIX = "other:";
export const namedRoleKey = (name: string) => `${NAMED_ROLE_PREFIX}${name.trim().replace(/\s+/g, " ").toLowerCase()}`;
export const isNamedRoleKey = (key: string) => key.startsWith(NAMED_ROLE_PREFIX);
/** What can be given to a kind (a named role is staff), or null for a key that is no kind. */
export const kindOfProfile = (key: string): ProfileKind | null => PROFILES.find((p) => p.key === key)?.kind ?? (isNamedRoleKey(key) ? "staff" : null);

/**
 * The permissions that can be given to a kind of person. A teacher's list has the whole school's (the staff's) too, off until ticked (2026-12-20,
 * the owner: every role can be given what the admin does).
 */
export const permissionsFor = (kind: ProfileKind): readonly string[] =>
  PERMISSIONS.filter((p) => p.for.includes(kind) || (kind === "teacher" && p.for.includes("staff"))).map((p) => p.key);

/** Whether a key on the Teacher list is about the whole school, not the teacher's own classes. */
export const isSchoolKeyOfTeacher = (key: string): boolean => !PERMISSIONS.some((p) => p.key === key && p.for.includes("teacher"));

/**
 * What each kind of person may do until the school decides (what they could do before there were permissions, so nothing changes by
 * itself): a teacher works with their own classes, a parent sees their children, the accountant the numbers, everyone else the calendar.
 */
const SCHOOL_DEFAULT = ["calendar.view"];
export const DEFAULT_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  teacher: ["calendar.view", "classwork.view", "classwork.manage", "exams.view", "exams.marks", "timetable.view"],
  // What was on every teacher's list and only a class teacher could use (2026-11-26: a list of its own).
  class_teacher: ["attendance.view", "attendance.mark", "leaves.view", "leaves.decide"],
  // A helper takes the class's attendance and only looks at its students' leave. (A Mother teacher has no list here: FOLLOWS.)
  helper_teacher: ["attendance.view", "attendance.mark", "leaves.view"],
  // The bus is new and is only the parent's own child's: it starts on, and the school unticks it in Permissions.
  parent: ["calendar.view", "child.attendance", "child.timetable", "child.exams", "child.diary", "child.leave", "child.transport", "child.documents", "child.fees"],
  // The accountant starts with the fees (the fee structure is their work) and, since 2026-12-07, the school's other money: expenses, salary and the reports.
  // The students' Excel too (2026-12-13, owner): they read every field of a student, and may download them.
  accountant: ["dashboard.view", "students.view", "students.export", "calendar.view", "fees.view", "fees.collect", "fees.manage", "accounts.reports", "expenses.view", "expenses.manage", "payroll.view", "payroll.manage", "events.view", "events.collect", "events.manage"],
  // Transport is new: the transport manager starts with it (nobody had it before, so nothing is taken away from anyone).
  transport: ["calendar.view", "transport.view", "transport.manage"],
  ...Object.fromEntries(PROFILES.filter((p) => p.kind === "staff" && p.key !== "accountant" && p.key !== "transport" && p.key !== "peon" && p.key !== "receptionist").map((p) => [p.key, SCHOOL_DEFAULT])),
  // The vice principal and the director (management) see a student's fees, only to look (2026-12-07, owner: "reception, accountant, admin, principal,
  // director, vice principal ko dikhe; teacher ko nahi"; owner chose "sirf dekhna"): the fee structure and each student's fees, no payment.
  vice_principal: [...SCHOOL_DEFAULT, "fees.view"],
  management: [...SCHOOL_DEFAULT, "fees.view"],
  // The receptionist's desk (2026-12-06, user: "jo receptionist ke end se hota hai wo sab default"): add students and teachers, look at everyone's attendance, the fees
  // and the buses, the certificates, the joining and experience letters, the timings and timetables (she can change the school timings), the papers of students,
  // teachers and staff (taking them is part of adding the person), and the admission inquiries, which are mostly hers. The school unticks or adds in Permissions; a school that has saved a list keeps it.
  receptionist: [
    "students.view",
    "students.add",
    "teachers.view",
    "teachers.add",
    "staff.view",
    "staff.add",
    "inquiries.view",
    "inquiries.manage",
    "attendance.view",
    "attendance.teachers",
    "attendance.staff",
    // She marks the teachers and the staff who did not scan (2026-12-26).
    "attendance.markPeople",
    "transport.view",
    "fees.view",
    "fees.collect",
    // Events and functions (2026-12-07): the desk takes their money too.
    "events.view",
    "events.collect",
    "documents.view",
    "letters.view",
    "letters.manage",
    "timetable.edit",
    "calendar.view",
    // The History panel (2026-12-08, owner): the desk sees who changed what too.
    "history.view",
  ],
  // The attendant's daily work: search the student list and record each collection.
  peon: ["calendar.view", "pickup.view", "pickup.release"],
};

/** A kind that has the same list as another until the school saves one of its own. */
export const FOLLOWS: Readonly<Record<string, string>> = { mother_teacher: "class_teacher" };

/** The logins that have a profile of their own (a staff login of any other kind is looked up by the person's role). */
export const PROFILE_OF_ROLE: Readonly<Record<string, string>> = { teacher: "teacher", parent: "parent", receptionist: "receptionist", accountant: "accountant", management: "management" };
