import { Building2, ClipboardList, FileDown, FileSpreadsheet, FileUp, ListChecks, MailOpen, MessageCircle, Upload, UserPlus, UserRoundX, type LucideIcon } from "lucide-react";
import type { AuthUser } from "../../types";
import { CHAT_ROLES } from "../../utils/chat";
import { canOnSchool } from "../../utils/permissions";
import { NAV_ITEMS, groupLabel, navVisible } from "./nav-config";

/** A page the menu's search can open. */
export interface FoundPage {
  label: string;
  /** Where it stands in the menu ("Finance & transport, Fees"), under its name. */
  place: string;
  href: string;
  icon: LucideIcon;
  /** More words people look for it by. */
  words: string;
}

/** Other words for a page of the menu, English and Hindi in English letters, as people of a school say them. */
const OTHER_WORDS: Record<string, string> = {
  "/dashboard": "home start",
  "/my-class": "students meri class",
  "/class-attendance": "hajri present absent",
  "/class-timetable": "timetable periods",
  "/class-diary": "classwork homework diary cw hw grihkarya",
  "/my-exams": "exam pariksha date sheet duty",
  "/my-results": "result marks marksheet number",
  "/class-tests": "marks unit test",
  "/my-syllabus": "chapters topics path",
  "/calendar": "holidays events chutti",
  "/super-admin/plans": "price subscription",
  "/super-admin/health": "logs errors",
  "/school/students": "children admission list bachche",
  "/teachers": "faculty shikshak",
  "/staff": "employees accountant receptionist karmchari",
  "/login-activity": "signed in online usage",
  "/inquiries": "enquiry enquiries admission leads",
  "/feedback-inbox": "complaint remarks",
  "/requests": "approval change unlock",
  "/school-class": "sections department",
  "/school/timings": "periods bell time shift",
  "/school/timetable": "periods subjects week",
  "/school/teacher-timetable": "periods week",
  "/school/exam-timetable": "date sheet datesheet pariksha schedule",
  "/teacher-activity": "homework classwork diary",
  "/school/exams": "test pariksha rooms seating",
  "/school/class-tests": "marks unit test",
  "/school/results": "marks marksheet report card number",
  "/attendance/students": "hajri present absent",
  "/attendance/teachers": "hajri present absent",
  "/attendance/staff": "hajri present absent",
  "/attendance/qr": "scan hajri",
  "/attendance/paid-leave": "chutti casual leave salary",
  "/school/arrangements": "substitute free teacher chutti",
  "/student-pickup": "dismissal gate handover",
  "/leaves": "chutti application student teacher staff requests",
  "/fees/structure": "fee amount instalment discount late fine",
  "/fees/students": "collect fee payment receipt due pending jama raseed paisa whatsapp reminder",
  "/fees/confirm": "own fees concession discount keep approve last session",
  "/events": "function program annual day picnic",
  "/transport/vehicles": "bus van gaadi",
  "/transport/drivers": "attendant conductor",
  "/transport/routes": "bus stops",
  "/transport/tracking": "bus map gps location",
  "/accounts/expenses": "spend bills kharcha",
  "/accounts/payroll": "salary slip vetan pay",
  "/accounts/overview": "income profit balance report",
  "/accounts/day-book": "cash daily report",
  "/letters": "joining experience appointment",
  "/documents": "id card report card admit card print certificate",
  "/school/academic-years": "session year",
  "/school/promotion": "next class pass fail stay new session roll numbers",
  "/permissions": "roles access rights",
  "/my-leave": "chutti application apply",
  "/my-letters": "joining experience",
  "/my-bus": "transport",
  "/my-documents": "upload aadhaar",
  "/my-salary": "slip vetan pay",
  "/subscription": "plan payment renew bill invoice",
  "/settings": "password profile personal details photo look colour theme dark appearance",
};

/** Pages that are reached from another page, not from the menu: who may open each is the same as on its route (routes/AppRoutes.tsx). */
const MORE_PAGES: (FoundPage & { keys: string[]; /** Makes something new, so not while a past year is open (read only). */ writes?: boolean })[] = [
  { label: "Add student", place: "Students", href: "/school/students/new", icon: UserPlus, words: "new admission admit naya bachcha", keys: ["students.add"], writes: true },
  { label: "Upload students", place: "Students", href: "/school/students/import", icon: FileUp, words: "bulk import excel", keys: ["students.add"], writes: true },
  { label: "Export students", place: "Students", href: "/school/students/export", icon: FileDown, words: "download excel list", keys: ["students.settings"] },
  { label: "Student form fields", place: "Students", href: "/school/students/fields", icon: ListChecks, words: "admission form required optional settings", keys: ["students.settings"], writes: true },
  { label: "Inactive students", place: "Students", href: "/school/students/inactive", icon: UserRoundX, words: "left tc transfer certificate old", keys: ["students.view"] },
  { label: "Add teacher", place: "Teachers", href: "/teachers/new", icon: UserPlus, words: "new join naya", keys: ["teachers.add"], writes: true },
  { label: "Upload teachers", place: "Teachers", href: "/teachers/import", icon: FileUp, words: "bulk import excel", keys: ["teachers.add"], writes: true },
  { label: "Export teachers", place: "Teachers", href: "/teachers/export", icon: FileDown, words: "download excel list", keys: ["teachers.export"] },
  { label: "Teacher form fields", place: "Teachers", href: "/teachers/fields", icon: ListChecks, words: "required optional settings", keys: ["teachers.settings"], writes: true },
  { label: "Add staff", place: "Staff", href: "/staff/new", icon: UserPlus, words: "new employee invite receptionist accountant naya", keys: ["staff.add"], writes: true },
  { label: "Staff form fields", place: "Staff", href: "/staff/fields", icon: ListChecks, words: "required optional settings", keys: ["staff.settings"], writes: true },
  { label: "Attendance register", place: "Attendance & leave, Attendance", href: "/attendance/students/register", icon: ClipboardList, words: "student monthly month hajri", keys: ["attendance.view"] },
  { label: "Upload paid fees", place: "Finance & transport, Fees", href: "/fees/students/upload", icon: Upload, words: "bulk import excel old payment", keys: ["fees.collect"], writes: true },
  { label: "School details", place: "Settings", href: "/settings?tab=school", icon: Building2, words: "name logo address phone branch board whatsapp naam pata", keys: ["school.settings"] },
  { label: "Letter templates", place: "Settings", href: "/settings?tab=letters", icon: MailOpen, words: "letterhead joining experience format", keys: ["letters.manage"] },
  { label: "Marksheet template", place: "Settings", href: "/settings?tab=marksheet", icon: FileSpreadsheet, words: "report card result design format", keys: ["documents.manage"] },
];

/** Every page this person can open by searching: their menu's own, Settings, Chat, and the pages behind them. */
export function searchablePages(user: AuthUser, { hasBus = false, readOnly = false } = {}): FoundPage[] {
  const menu = NAV_ITEMS.filter((item) => navVisible(item, user, { hasBus })).map((item) => ({
    label: item.title ?? item.label,
    place: [groupLabel(item.group, user.role), item.submenu].filter(Boolean).join(", "),
    href: item.href,
    icon: item.icon,
    words: OTHER_WORDS[item.href] ?? "",
  }));
  const chat = CHAT_ROLES.includes(user.role) ? [{ label: "Chat", place: "Top bar", href: "/chat", icon: MessageCircle, words: "message talk baat" }] : [];
  const more = MORE_PAGES.filter((page) => !(page.writes && readOnly) && canOnSchool(user, ...page.keys));
  return [...menu, ...chat, ...more];
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const joined = (text: string) => plain(text).replace(/ /g, "");

/** How well a page answers what was typed: 0 is the best, null is not at all. */
function rank(page: FoundPage, typed: string): number | null {
  const label = plain(page.label);
  // The whole word first: "fee" is Fee structure before Feedback Inbox.
  if (`${label} `.startsWith(`${typed} `)) return 0;
  if (label.split(" ").includes(typed)) return 1;
  if (label.startsWith(typed)) return 2;
  const words = typed.split(" ");
  const startsOne = (text: string) => {
    const those = plain(text).split(" ");
    return words.every((word) => those.some((w) => w.startsWith(word)));
  };
  if (startsOne(page.label)) return 3;
  // "time table" finds Timetable, "daybook" finds Day book.
  if (typed.length > 2 && joined(page.label).includes(joined(typed))) return 4;
  if (startsOne(`${page.label} ${page.place}`)) return 5;
  return startsOne(`${page.label} ${page.place} ${page.words}`) ? 6 : null;
}

/** The pages for what was typed, the best first; pages that answer it equally well stay in the menu's order. */
export function searchPages(pages: FoundPage[], query: string): FoundPage[] {
  const typed = plain(query);
  if (!typed) return [];
  return pages
    .flatMap((page) => {
      const place = rank(page, typed);
      return place === null ? [] : [{ page, place }];
    })
    .sort((a, b) => a.place - b.place)
    .map(({ page }) => page);
}
