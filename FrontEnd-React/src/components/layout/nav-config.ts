import {
  Users,
  FolderOpen,
  ArrowLeftRight,
  Award,
  Backpack,
  FileText,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CalendarMinus,
  ClipboardCheck,
  Clock3,
  CalendarDays,
  Bus,
  CalendarRange,
  ClipboardList,
  LayoutDashboard,
  Mail,
  MailCheck,
  MessagesSquare,
  MessageSquareText,
  FileLock2,
  MailOpen,
  NotebookPen,
  Rocket,
  School,
  Settings2,
  UserCog,
  ShieldCheck,
  Route,
  MapPinned,
  UserRoundCog,
  UserCheck,
  UsersRound,
  HeartPulse,
  IndianRupee,
  Wallet,
  Landmark,
  BadgeIndianRupee,
  ReceiptIndianRupee,
  BookOpenCheck,
  Scale,
  type LucideIcon,
  ReceiptText,
  QrCode,
  CalendarHeart,
  CreditCard,
  PartyPopper,
  Activity,
  BadgePercent,
} from "lucide-react";
import type { AuthUser, UserRole } from "../../types";
import { FULL_ACCESS_ROLES, can, canOnSchool, isDriver, mayConfirmFees, maySubscribe } from "../../utils/permissions";
import { decidesRequests } from "../../utils/changeRequests";

/**
 * The headings of the menu, in the order they stand (2026-11-29): the daily start, the people, what is taught, who came and who is away, the
 * money and the buses, the papers, setting the school up, a person's own leave and letters, and their account.
 */
export type MenuHeading =
  | "Main"
  | "People"
  | "Academics"
  | "Attendance & leave"
  | "Finance & transport"
  | "Office"
  | "School setup"
  | "My work"
  | "Account";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  roles: UserRole[];
  /**
   * The permissions that show this page to a person who is not in `roles`: anyone whose kind of person has ANY of them (the school's
   * Permissions page). The school admin and the principal see a page only through `roles`; the platform team never through this.
   */
  permission?: string[];
  /**
   * A page about the WHOLE school (every student, every class's attendance): a teacher, a parent or a student is not given it by their own
   * list, because what they may do is about their own classes or children (the server refuses them these pages too). A teacher who is also on
   * the staff (a Coordinator who takes a class) is given it by what their staff role's list has (`schoolPermissions`, 2026-11-26).
   */
  schoolWide?: boolean;
  /** Only for a person who holds a post in a class (`holdsClass`): their class's Attendance. */
  ofClass?: boolean;
  /** Only while the person has a school bus of their own (`useHasBus`): My bus. */
  ridersOnly?: boolean;
  /** Only for a teacher's sign-in (a page the server gives to nobody else, whatever their permissions say). */
  teachersOnly?: boolean;
  /** Not a row of the side menu: opened from the account menu at the top (Settings). */
  inAccountMenu?: boolean;
  /** Not for a teacher who has this key: their own page of the same name already lists what this one does. */
  teachersHaveOwn?: string;
  /** Not for whoever has this key on the whole school: another row opens the same page for them, with more on it. */
  unless?: string;
  /** Only for whoever answers change requests: the school admin, the principal when the admin allows it, and whoever was given it (docs/requests.md). */
  decidersOnly?: boolean;
  /** For whoever pays the subscription (maySubscribe), whatever their role. */
  subscribers?: boolean;
  /** For whoever decides on special fees (mayConfirmFees), whatever their role. */
  feeConfirmers?: boolean;
  /** The menu heading this item sits under (also the small words above the page's name in the top bar). Items of one group are kept next to each other. */
  group: MenuHeading;
  /** What the top bar calls the page, when the menu's short word would not say it ("Teacher attendance", where the menu says "Teacher"). */
  title?: string;
  /**
   * The row of the menu this page is nested under ("Timetable", "Attendance"): the row opens its pages one step further in when it is clicked.
   * Pages of one submenu are kept next to each other; the row takes its icon from `SUBMENUS`.
   */
  submenu?: string;
  /** Show the number waiting for approval next to the label: of schools, of admins' role change requests, or of leaves. */
  pendingBadge?: "schools" | "roleChanges" | "health" | "leaves";
  /** Planned but not built yet: the menu marks it "Soon" and its page explains what it will do. */
  comingSoon?: boolean;
}

// The menu holds the pages that exist today; planned modules in constants/modules.ts stay out until they are built.
// The menu draws a heading whenever the group changes, so keep the items of one group together.
export const NAV_ITEMS: NavItem[] = [
  // Main
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    roles: [
      "super_admin",
      "school_admin",
      "principal",
      "accountant",
      "teacher",
      "receptionist",
      "management",
      "staff",
      "parent",
      "student",
    ],
    group: "Main",
  },
  {
    // Every teacher's (2026-12-03): the classes they hold or teach, with their students and who came.
    label: "My class",
    href: "/my-class",
    icon: Users,
    roles: ["teacher"],
    group: "Main",
  },
  {
    // The day's attendance of that class (2026-12-03).
    label: "Attendance",
    href: "/class-attendance",
    icon: ClipboardCheck,
    roles: ["teacher"],
    ofClass: true,
    group: "Main",
  },
  {
    // Their own periods, and for a post holder their class's week (2026-12-03). Follows "See timetables" (Permissions).
    label: "Time table",
    href: "/class-timetable",
    icon: CalendarClock,
    roles: [],
    permission: ["timetable.view"],
    group: "Main",
  },
  {
    // A teacher's day of class work and homework (2026-12-03): theirs to write, and for a class teacher their class's.
    label: "CW & Homework",
    href: "/class-diary",
    icon: NotebookPen,
    roles: [],
    permission: ["classwork.view"],
    group: "Main",
  },
  {
    // Every teacher's (2026-12-03): the exam time table, and the rooms with who is on duty. Follows "See exams" (Permissions).
    label: "Exams",
    href: "/my-exams",
    icon: ClipboardList,
    roles: [],
    permission: ["exams.view"],
    teachersOnly: true,
    group: "Main",
  },
  {
    // A teacher's marksheets (2026-12-04): the marks of the subjects they teach, written here.
    label: "Add marks",
    href: "/my-results",
    icon: Award,
    roles: [],
    permission: ["exams.view"],
    teachersOnly: true,
    group: "Main",
  },
  {
    // A teacher's class tests (2026-12-11; they were a tab of Result): their own, apart from the school's exams.
    label: "Class tests",
    href: "/class-tests",
    icon: ClipboardCheck,
    roles: [],
    permission: ["classwork.view"],
    teachersOnly: true,
    group: "Main",
  },
  {
    // The chapters of a teacher's subjects and by when they will be finished (2026-12-30; they were tabs of CW & Homework).
    label: "Syllabus & Target",
    href: "/my-syllabus",
    icon: BookOpenCheck,
    roles: [],
    permission: ["classwork.view"],
    teachersOnly: true,
    group: "Main",
  },
  {
    // The school's holidays and events (2026-11-04): the school adds them, everyone of the school (teachers, parents) sees them.
    label: "Calendar",
    href: "/calendar",
    icon: CalendarDays,
    roles: ["school_admin", "principal"],
    permission: ["calendar.view"],
    group: "Main",
  },
  {
    label: "Schools",
    href: "/super-admin/schools",
    icon: Building2,
    roles: ["super_admin"],
    group: "Main",
    pendingBadge: "schools",
  },
  {
    // The price per student and where each school's subscription stands (docs/subscription.md).
    label: "Plan",
    href: "/super-admin/plans",
    icon: IndianRupee,
    roles: ["super_admin"],
    group: "Main",
  },
  {
    // School admins asking to change their own role (2026-12-20).
    label: "Role changes",
    href: "/super-admin/role-changes",
    icon: UserCog,
    roles: ["super_admin"],
    group: "Main",
    pendingBadge: "roleChanges",
  },
  {
    // Each school's students, teachers and sign-ins, and the failures kept for it (docs/school-health.md). The number: logs of the last day.
    label: "School health",
    href: "/super-admin/health",
    icon: HeartPulse,
    roles: ["super_admin"],
    group: "Main",
    pendingBadge: "health",
  },
  // People
  {
    // Students is ONE row (2026-11-22): its lists (Active students, New admissions, Inactive) are tabs on its page, not pages of a submenu.
    label: "Students",
    href: "/school/students",
    icon: Backpack,
    roles: ["school_admin", "principal"],
    permission: ["students.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // Teachers is ONE row (2026-11-22), like Students: the active and the inactive teachers are tabs on its page, not pages of a submenu.
    label: "Teachers",
    href: "/teachers",
    icon: UsersRound,
    roles: ["school_admin", "principal"],
    permission: ["teachers.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // The people who work for the school without teaching (a receptionist, an accountant, the management): added with a role and an email,
    // invited by email, they set a password and sign in (2026-11-07). STAFF_MANAGERS in constants/staffMembers.ts.
    label: "Staff",
    href: "/staff",
    icon: UserCog,
    roles: ["school_admin", "principal"],
    permission: ["staff.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // Who of the teachers and staff signed in, and how long they used the software (2026-12-13, docs/login-activity.md).
    label: "Login activity",
    href: "/login-activity",
    icon: Activity,
    roles: ["school_admin", "principal"],
    permission: ["loginactivity.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // Admission inquiries (2026-12-06, docs/inquiries.md): the receptionist writes down each family that asks, the admin sees them all.
    label: "Inquiries",
    href: "/inquiries",
    icon: MessagesSquare,
    roles: ["school_admin", "principal"],
    permission: ["inquiries.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // What the teachers wrote about children (2026-12-18, docs/feedback.md): the school admin and the principal read it all, newest first.
    label: "Feedback Inbox",
    href: "/feedback-inbox",
    icon: MessageSquareText,
    roles: ["school_admin", "principal"],
    permission: ["feedback.view"],
    schoolWide: true,
    group: "People",
  },
  {
    // Change requests (2026-12-08, docs/requests.md): what was given once (a document, a resume, a CW/HW photo, marks) is changed again only
    // when the school admin accepts a request; the newest on top.
    label: "Requests",
    href: "/requests",
    icon: FileLock2,
    roles: ["school_admin", "principal"],
    permission: ["requests.decide"],
    schoolWide: true,
    decidersOnly: true,
    group: "People",
  },
  // Academics
  {
    // The school's class overview and its setup page share one menu entry. Manage classes from the overview; Students stays separate.
    label: "Classes",
    href: "/school-class",
    icon: School,
    roles: ["school_admin", "principal"],
    permission: ["classes.view"],
    schoolWide: true,
    group: "Academics",
  },
  {
    // School timings and class timetables are one row, right after Classes: the day first, then each class's week.
    label: "School timings",
    href: "/school/timings",
    icon: Clock3,
    roles: ["school_admin", "principal"],
    permission: ["timetable.edit"],
    schoolWide: true,
    group: "Academics",
    submenu: "Timetable",
  },
  {
    // Each class's weekly timetable. Its subjects page and a teacher's week are longer addresses under it, so they light it up too.
    label: "Class timetables",
    href: "/school/timetable",
    icon: CalendarClock,
    roles: ["school_admin", "principal"],
    permission: ["timetable.edit"],
    schoolWide: true,
    group: "Academics",
    submenu: "Timetable",
  },
  {
    // Type a teacher's name: every class they teach and the hours (2026-12-07).
    label: "Teacher timetable",
    href: "/school/teacher-timetable",
    icon: Users,
    roles: ["school_admin", "principal"],
    permission: ["timetable.edit"],
    schoolWide: true,
    group: "Academics",
    submenu: "Timetable",
  },
  {
    // The exams' timetables (2026-12-09): made here by whoever has Test & Exam (a table of schedules and an Add exam schedule form, the Exam page's
    // Exam Time Table tab went here), and looked at day by day by whoever has the timetable (2026-12-07, the reception's).
    label: "Exam timetable",
    href: "/school/exam-timetable",
    icon: ClipboardList,
    roles: ["school_admin", "principal"],
    permission: ["timetable.edit", "exams.manage"],
    schoolWide: true,
    group: "Academics",
    submenu: "Timetable",
  },
  {
    // The day, teacher by teacher (2026-12-03): what each taught, the homework, and who has not written.
    label: "Teacher Daily Report",
    href: "/teacher-activity",
    icon: NotebookPen,
    roles: ["school_admin", "principal"],
    permission: ["progress.view"],
    group: "Academics",
  },
  {
    // Exams and tests of the year (2026-11-06): Half-Yearly, Annual, Unit, Monthly, Class test. A row of its own (2026-11-26, the user:
    // "Exam ka alag tab"; it was Test & Exam under Manage school): the page has the tabs Exams, Students and Rooms (the timetable is under Timetable > Exam timetable).
    label: "Exam",
    href: "/school/exams",
    icon: ClipboardList,
    roles: ["school_admin", "principal"],
    permission: ["exams.manage"],
    schoolWide: true,
    group: "Academics",
  },
  {
    // The class tests the teachers set, and their marks (2026-12-11): the school reads them. Under Exam.
    label: "Class tests",
    href: "/school/class-tests",
    icon: ClipboardCheck,
    roles: ["school_admin", "principal"],
    permission: ["classtests.view"],
    schoolWide: true,
    teachersHaveOwn: "classwork.view",
    group: "Academics",
  },
  {
    // How each class did in an exam, and its children's marks (2026-12-04): its own row under Exam.
    label: "Result",
    href: "/school/results",
    icon: Award,
    roles: ["school_admin", "principal"],
    permission: ["exams.manage"],
    schoolWide: true,
    group: "Academics",
  },
  // Attendance & leave
  {
    // Attendance, for the people who run the school: one row of the menu that opens Student, Teacher and Staff (2026-11-10; they were three tabs).
    // A teacher marks themselves present on their home; a class teacher takes a class's attendance in its work page.
    label: "Student",
    title: "Student attendance",
    href: "/attendance/students",
    icon: Backpack,
    roles: ["school_admin", "principal"],
    permission: ["attendance.view"],
    schoolWide: true,
    group: "Attendance & leave",
    submenu: "Attendance",
  },
  {
    label: "Teacher",
    title: "Teacher attendance",
    href: "/attendance/teachers",
    icon: UsersRound,
    roles: ["school_admin", "principal"],
    // Whoever marks the teachers and the staff (2026-12-26) opens it too.
    permission: ["attendance.teachers", "attendance.markPeople"],
    schoolWide: true,
    group: "Attendance & leave",
    submenu: "Attendance",
  },
  {
    label: "Staff",
    title: "Staff attendance",
    href: "/attendance/staff",
    icon: UserRoundCog,
    roles: ["school_admin", "principal"],
    permission: ["attendance.staff", "attendance.markPeople"],
    schoolWide: true,
    group: "Attendance & leave",
    submenu: "Attendance",
  },
  {
    // The QR the school prints; teachers and staff scan it with the app (2026-12-05).
    label: "QR code",
    title: "QR attendance",
    href: "/attendance/qr",
    icon: QrCode,
    roles: ["school_admin", "principal"],
    permission: ["attendance.qr"],
    schoolWide: true,
    group: "Attendance & leave",
    submenu: "Attendance",
  },
  {
    // How many days of leave a year are paid for teachers and staff (2026-12-23).
    label: "Paid leave",
    title: "Paid leave",
    href: "/attendance/paid-leave",
    icon: CalendarHeart,
    roles: ["school_admin", "principal"],
    permission: ["attendance.paidLeave"],
    schoolWide: true,
    group: "Attendance & leave",
    submenu: "Attendance",
  },
  {
    // Every leave the school answers on one page (2026-12-30, the owner: "leave ka ek hi tab"): the students', the teachers' and the staff's, each a tab.
    label: "Leave",
    href: "/leaves",
    icon: MailCheck,
    roles: ["school_admin", "principal"],
    permission: ["staffleaves.view"],
    schoolWide: true,
    pendingBadge: "leaves",
    group: "Attendance & leave",
  },
  {
    // The same page for a person who sees only the children's leave: a class teacher, their classes' (2026-11-04).
    label: "Student leave",
    href: "/leaves",
    icon: MailCheck,
    roles: [],
    permission: ["leaves.view"],
    unless: "staffleaves.view",
    pendingBadge: "leaves",
    group: "Attendance & leave",
  },
  {
    // The day's arrangement (2026-11-22): who is away, their periods, and a free teacher put in for each. A row of its own, not a page of Timetable
    // (user, 2026-11-24).
    label: "Arrangements",
    href: "/school/arrangements",
    icon: ArrowLeftRight,
    roles: ["school_admin", "principal"],
    permission: ["timetable.edit"],
    schoolWide: true,
    group: "Attendance & leave",
  },
  {
    // A small dismissal screen for the attendant, with a dated handover register for the school.
    label: "Student pickup",
    href: "/student-pickup",
    icon: UserCheck,
    roles: ["school_admin", "principal"],
    permission: ["pickup.view", "pickup.register"],
    schoolWide: true,
    group: "Attendance & leave",
  },
  // Finance & transport
  {
    // Fees: one row of the menu that opens its pages; for the people the school allowed (fees.view / fees.manage).
    label: "Fee structure",
    href: "/fees/structure",
    icon: IndianRupee,
    roles: ["school_admin", "principal"],
    permission: ["fees.view"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Fees",
  },
  {
    // Student fees (2026-11-28): every student's fees, payments and receipts.
    label: "Student fees",
    href: "/fees/students",
    icon: ReceiptText,
    roles: ["school_admin", "principal"],
    permission: ["fees.collect", "fees.manage"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Fees",
  },
  {
    // Special fees (2026-12-30): a student's own fees, concession or payment days from last session, kept or not in this one.
    label: "Special fees",
    href: "/fees/confirm",
    icon: BadgePercent,
    roles: ["school_admin"],
    feeConfirmers: true,
    group: "Finance & transport",
    submenu: "Fees",
  },
  {
    // Events and functions (2026-12-07, owner: "Event & Function ka tab banao... ise school fees se alag rakhna"): a program and the money it asks.
    label: "Events & functions",
    href: "/events",
    icon: PartyPopper,
    roles: ["school_admin", "principal"],
    permission: ["events.view", "events.collect", "events.manage"],
    schoolWide: true,
    group: "Finance & transport",
  },
  {
    // Transport (2026-11-10): the school's vehicles, the drivers and attendants, and the routes with their stops: one row of the menu that opens
    // Vehicles, Drivers and Routes. For the people the school allowed (transport.view / transport.manage).
    label: "Vehicles",
    href: "/transport/vehicles",
    icon: Bus,
    roles: ["school_admin", "principal"],
    permission: ["transport.view"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Transport",
  },
  {
    label: "Drivers",
    href: "/transport/drivers",
    icon: UserRoundCog,
    roles: ["school_admin", "principal"],
    permission: ["transport.view"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Transport",
  },
  {
    label: "Routes",
    href: "/transport/routes",
    icon: Route,
    roles: ["school_admin", "principal"],
    permission: ["transport.view"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Transport",
  },
  {
    // Live tracking (2026-11-19): where each vehicle is now, from the driver's phone, on a map. Taken away 2026-12-07, brought back 2026-12-14.
    label: "Live tracking",
    href: "/transport/tracking",
    icon: MapPinned,
    roles: ["school_admin", "principal"],
    permission: ["transport.view"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Transport",
  },
  {
    // The accountant's desk (2026-12-07, docs/accounts.md): what the school spends, the salary it pays, and every rupee of a day.
    label: "Expenses",
    href: "/accounts/expenses",
    icon: ReceiptIndianRupee,
    roles: ["school_admin", "principal"],
    permission: ["expenses.view", "expenses.manage"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Accounts",
  },
  {
    label: "Payroll",
    href: "/accounts/payroll",
    icon: BadgeIndianRupee,
    roles: ["school_admin", "principal"],
    permission: ["payroll.view", "payroll.manage"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Accounts",
  },
  {
    label: "Money overview",
    href: "/accounts/overview",
    icon: Scale,
    roles: ["school_admin", "principal"],
    permission: ["accounts.reports"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Accounts",
  },
  {
    label: "Day book",
    href: "/accounts/day-book",
    icon: BookOpenCheck,
    roles: ["school_admin", "principal"],
    permission: ["accounts.reports"],
    schoolWide: true,
    group: "Finance & transport",
    submenu: "Accounts",
  },
  // Office
  {
    // Joining and experience letters of every teacher and staff member (docs/letters.md).
    label: "Letters",
    href: "/letters",
    icon: MailOpen,
    roles: ["school_admin", "principal"],
    permission: ["letters.view"],
    schoolWide: true,
    group: "Office",
  },
  {
    // Documents (2026-11-19): the ID cards and the exam report cards of a class, to print; for the people the school allowed (documents.view).
    label: "Documents",
    href: "/documents",
    icon: FileText,
    roles: ["school_admin", "principal"],
    permission: ["documents.view"],
    schoolWide: true,
    group: "Office",
  },
  // School setup
  {
    label: "Academic years",
    href: "/school/academic-years",
    icon: CalendarRange,
    roles: ["school_admin", "principal"],
    permission: ["years.manage"],
    schoolWide: true,
    group: "School setup",
  },
  {
    // Who goes to which class when the year ends; the school admin approves the list.
    label: "Promotion",
    href: "/school/promotion",
    icon: Rocket,
    roles: ["school_admin", "principal"],
    permission: ["promotion.manage"],
    schoolWide: true,
    group: "School setup",
  },
  {
    // What each kind of person of the school (Receptionist, Teacher, Parent...) may do, with checkboxes (2026-11-10). Only the school admin changes it.
    label: "Permissions",
    href: "/permissions",
    icon: ShieldCheck,
    roles: ["school_admin"],
    group: "School setup",
  },
  // My work
  {
    // A teacher's or a staff member's own leave (2026-11-24): they ask the school from their login and see its answer. The school answers on Leave.
    label: "My leave",
    href: "/my-leave",
    icon: CalendarMinus,
    roles: ["teacher", "principal", "accountant", "receptionist", "management", "staff"],
    group: "My work",
  },
  {
    // The letters the school made for the signed-in teacher or staff member (docs/letters.md).
    label: "My letters",
    href: "/my-letters",
    icon: Mail,
    roles: ["teacher", "principal", "accountant", "receptionist", "management", "staff"],
    group: "My work",
  },
  {
    // The school bus the school gave them, and where it is while it is live (2026-12-15); only while they have one.
    label: "My bus",
    href: "/my-bus",
    icon: Bus,
    roles: ["teacher", "principal", "accountant", "receptionist", "management", "staff"],
    ridersOnly: true,
    group: "My work",
  },
  {
    // Their own joining documents: what the school has, and upload the rest (docs/profiles.md, 2026-12-05).
    label: "My documents",
    href: "/my-documents",
    icon: FolderOpen,
    roles: ["teacher", "principal", "accountant", "receptionist", "management", "staff"],
    group: "My work",
  },
  {
    // Their own paid salary slips, each a PDF (docs/accounts.md, 2026-12-07).
    label: "My salary",
    href: "/my-salary",
    icon: BadgeIndianRupee,
    roles: ["teacher", "accountant", "receptionist", "management", "staff"],
    group: "My work",
  },
  // Account
  {
    // What the school pays for the software: its administrator, and whoever of the people who run the school was given it.
    label: "Subscription",
    href: "/subscription",
    icon: CreditCard,
    roles: ["school_admin"],
    subscribers: true,
    group: "Account",
  },
  {
    label: "Settings",
    href: "/settings",
    // Not a row of the side menu: it is in the account menu at the top (2026-12-20). Kept here for the page's title.
    inAccountMenu: true,
    icon: Settings2,
    roles: ["super_admin", "school_admin", "principal", "accountant", "teacher", "receptionist", "management", "staff", "parent", "student"],
    group: "Account",
  },
];

/** Whether this person's menu has the entry: by their role, or (for anyone but the people who run the school and the platform team) by a permission. */
export function navVisible(item: NavItem, user: AuthUser, own: { hasBus?: boolean } = {}): boolean {
  if (item.ridersOnly && !own.hasBus) return false;
  if (item.group === "My work" && isDriver(user)) return false; // a driver has no leave, letters, documents or salary pages here
  if (item.ofClass && !user.holdsClass) return false;
  if (item.teachersOnly && user.role !== "teacher") return false;
  if (item.teachersHaveOwn && user.role === "teacher" && can(user, item.teachersHaveOwn)) return false;
  if (item.unless && canOnSchool(user, item.unless)) return false;
  if (item.decidersOnly && !decidesRequests(user)) return false;
  if (item.subscribers) return maySubscribe(user);
  if (item.feeConfirmers) return mayConfirmFees(user);
  if (item.roles.includes(user.role)) return true;
  if (!item.permission || user.role === "super_admin" || FULL_ACCESS_ROLES.includes(user.role)) return false;
  return item.schoolWide ? canOnSchool(user, ...item.permission) : can(user, ...item.permission);
}

/**
 * The menu entry the page belongs to. The longest matching address wins, so when one entry's address is the start of
 * another's only the longer one lights up.
 */
/** Where a person was when they opened a page that sits under another menu entry (see `cameFrom`). */
export interface CameFrom {
  /** An address of the app, with its filters. */
  href: string;
  /** What the way back is called ("Students", "Class 5"); the page's own word when missing. */
  label?: string;
}

/**
 * The state of a link that opens a child page: Add student is part of Students, but a person who pressed it on a class-filtered list or a
 * class page is still working there, so the correct sidebar entry stays lit and the way back leads to where they were.
 */
export const cameFrom = (href: string, label?: string) => ({ cameFrom: { href, label } });

/** What a link said about where the person came from; nothing unless it is an address of this app (never another site). */
export function cameFromOf(state: unknown): CameFrom | null {
  const from = (state as { cameFrom?: { href?: unknown; label?: unknown } } | null)?.cameFrom;
  if (!from || typeof from.href !== "string" || !from.href.startsWith("/") || from.href.startsWith("//")) return null;
  return { href: from.href, label: typeof from.label === "string" ? from.label : undefined };
}

/** The address the menu is lit by: the page the person came from when the link said so, else the page's own address. */
export function pathForMenu(location: { pathname: string; state: unknown; search?: string }): string {
  const from = cameFromOf(location.state);
  return from ? from.href.split(/[?#]/)[0] : location.pathname;
}

/** What the top bar calls the page of a menu entry. */
export const pageTitleOf = (item: NavItem | undefined): string => item?.title ?? item?.label ?? "Dashboard";

export function activeNavItem(pathname: string, items: readonly NavItem[] = NAV_ITEMS): NavItem | undefined {
  // A department's own screen is reached from the Classes page (Manage), so both addresses light the same sidebar entry.
  if (pathname === "/school/classes" || pathname.startsWith("/school/classes/")) {
    return items.find((item) => item.href === "/school-class");
  }
  // The class-filtered student list and the management routes share the single Students menu entry.
  if (pathname === "/school-class/students" || pathname.startsWith("/school-class/students/")) {
    return items.find((item) => item.href === "/school/students");
  }
  // Old Manage Teacher addresses stay valid, but now light up the single Teacher section.
  if (pathname === "/school/teachers" || pathname.startsWith("/school/teachers/")) {
    return items.find((item) => item.href === "/teachers");
  }
  return items
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/** The rows of the menu that open their own pages (`NavItem.submenu`): the row's name is the key, and it takes this icon. */
export const SUBMENUS: Record<string, { icon: LucideIcon }> = {
  Timetable: { icon: CalendarClock },
  Attendance: { icon: CalendarCheck2 },
  Transport: { icon: Bus },
  Fees: { icon: Wallet },
  Accounts: { icon: Landmark },
};

/**
 * The small capital words above the page's name in the top bar: the heading the page stands under in the menu; the school's name for the
 * pages of Main and Account, and for a page with no entry.
 */
export function kickerOf(item: NavItem | undefined, school: string): string {
  if (!item || item.group === "Main" || item.group === "Account") return school;
  return item.group;
}

/** The menu heading as the person sees it: the platform team has a single "Platform" section. */
export const groupLabel = (group: MenuHeading, role: UserRole) =>
  role === "super_admin" ? "Platform" : group;

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin",
  school_admin: "School Admin",
  principal: "Principal",
  accountant: "Accountant",
  teacher: "Teacher",
  receptionist: "Receptionist",
  management: "Management",
  staff: "Staff",
  parent: "Parent",
  student: "Student",
};
