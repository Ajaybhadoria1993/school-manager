import { describe, expect, it } from "vitest";
import type { AuthUser, UserRole } from "../../../types";
import { NAV_ITEMS, SUBMENUS, activeNavItem, cameFrom, kickerOf, navVisible, pageTitleOf, pathForMenu } from "../nav-config";

/** A person of the given kind; `permissions` omitted means the usual list of the kind (what the school has not changed). */
const person = (role: UserRole, permissions?: string[]): AuthUser => ({ id: "u1", name: "A", email: null, username: null, role, tenantId: "t1", emailVerifiedAt: null, ...(permissions ? { permissions } : {}) });
const menuOf = (user: AuthUser) => NAV_ITEMS.filter((i) => navVisible(i, user));
const labelsOf = (user: AuthUser) => menuOf(user).map((i) => i.label);

/** The menu as a person reads it: each heading with its rows in order; the pages of a row that opens are in brackets behind its name. */
const headingsOf = (user: AuthUser) => {
  const headings: [string, string[]][] = [];
  for (const item of menuOf(user)) {
    if (headings[headings.length - 1]?.[0] !== item.group) headings.push([item.group, []]);
    const rows = headings[headings.length - 1][1];
    if (!item.submenu) rows.push(item.label);
    else if (rows[rows.length - 1]?.startsWith(`${item.submenu} (`)) rows[rows.length - 1] = rows[rows.length - 1].replace(/\)$/, `, ${item.label})`);
    else rows.push(`${item.submenu} (${item.label})`);
  }
  return headings;
};

describe("the headings of the menu and the order under them (2026-11-29)", () => {
  it("the school admin: Main, People, Academics, Attendance & leave, Finance & transport, Office, School setup, Account", () => {
    expect(headingsOf(person("school_admin"))).toEqual([
      ["Main", ["Dashboard", "Calendar"]],
      ["People", ["Students", "Teachers", "Staff", "Login activity", "Inquiries", "Feedback Inbox", "Requests"]],
      ["Academics", ["Classes", "Timetable (School timings, Class timetables, Teacher timetable, Exam timetable)", "Teacher Daily Report", "Exam", "Class tests", "Result"]],
      ["Attendance & leave", ["Attendance (Student, Teacher, Staff, QR code, Paid leave)", "Leave & arrangements", "Student pickup", "Student leave"]],
      ["Finance & transport", ["Fees (Fee structure, Student fees, Special fees)", "Events & functions", "Transport (Vehicles, Drivers, Routes, Live tracking)", "Accounts (Expenses, Payroll, Money overview, Day book)"]],
      ["Office", ["Letters", "Documents"]],
      ["School setup", ["Academic years", "Promotion", "Permissions"]],
      ["Account", ["Subscription", "Settings"]],
    ]);
  });

  it("a teacher's own leave and letters stand together under My work, above Account", () => {
    expect(headingsOf(person("teacher"))).toEqual([
      ["Main", ["Dashboard", "My class", "Time table", "CW & Homework", "Exams", "Result", "Class tests", "Syllabus & Target", "Calendar"]],
      ["Attendance & leave", ["Student leave"]],
      ["My work", ["My leave", "My letters", "My documents", "My salary"]],
      ["Account", ["Settings"]],
    ]);
  });

  it("the receptionist, with the desk the school was given (2026-12-07): her people, inquiries, the timings and timetables, attendance, fees, transport, letters and papers, and nothing of the school's setup", () => {
    expect(headingsOf(person("receptionist"))).toEqual([
      ["Main", ["Dashboard", "Calendar"]],
      ["People", ["Students", "Teachers", "Staff", "Inquiries"]],
      ["Academics", ["Timetable (School timings, Class timetables, Teacher timetable, Exam timetable)"]],
      ["Attendance & leave", ["Attendance (Student, Teacher, Staff)", "Leave & arrangements"]],
      ["Finance & transport", ["Fees (Fee structure, Student fees)", "Events & functions", "Transport (Vehicles, Drivers, Routes, Live tracking)"]],
      ["Office", ["Letters", "Documents"]],
      ["My work", ["My leave", "My letters", "My documents", "My salary"]],
      ["Account", ["Settings"]],
    ]);
  });

  it("a parent has only Main and Account", () => {
    expect(headingsOf(person("parent"))).toEqual([
      ["Main", ["Dashboard", "Calendar"]],
      ["Account", ["Settings"]],
    ]);
  });

  it("no item is left under the old headings", () => {
    for (const old of ["Overview", "Manage school", "Admin"]) expect(NAV_ITEMS.map((i) => i.group)).not.toContain(old);
  });
});

describe("one run of each heading (found in the real app, 2026-11-22)", () => {
  it("the items of a heading sit together, so the menu draws each heading once (one was drawn twice, and React warned of a repeated key)", () => {
    for (const who of [person("school_admin"), person("principal"), person("super_admin"), person("accountant"), person("teacher"), person("receptionist", ["students.view", "documents.view", "fees.view"])]) {
      const runs = headingsOf(who).map(([name]) => name);
      expect(new Set(runs).size, runs.join(" > ")).toBe(runs.length);
    }
  });
});

describe("Class tests has a row of its own (2026-12-11)", () => {
  it("a teacher's stands after Result, the school's under Exam, and neither sees the other's", () => {
    const teacher = menuOf(person("teacher", ["exams.view", "classwork.view"])).map((i) => i.href);
    expect(teacher.indexOf("/class-tests")).toBe(teacher.indexOf("/my-results") + 1);
    expect(teacher).not.toContain("/school/class-tests");
    for (const role of ["school_admin", "principal"] as const) {
      const head = menuOf(person(role)).map((i) => i.href);
      expect(head.indexOf("/school/class-tests")).toBe(head.indexOf("/school/exams") + 1);
      expect(head).not.toContain("/class-tests");
    }
    expect(activeNavItem("/class-tests")).toMatchObject({ label: "Class tests", href: "/class-tests" });
    expect(activeNavItem("/school/class-tests")).toMatchObject({ label: "Class tests", group: "Academics" });
  });
});

describe("what only the admin had, given with a box (2026-12-20)", () => {
  const GIVEN = ["loginactivity.view", "feedback.view", "classtests.view", "requests.decide"];
  const given = (role: UserRole): AuthUser => ({ ...person(role, GIVEN), schoolPermissions: GIVEN, decidesRequests: true });

  it("shows Login activity, Feedback Inbox, Class tests and Requests to one of the staff who was given them", () => {
    const menu = menuOf(given("staff"));
    expect(menu.map((i) => i.label)).toEqual(expect.arrayContaining(["Login activity", "Feedback Inbox", "Requests", "Class tests"]));
    expect(menu.filter((i) => i.href === "/school/class-tests")).toHaveLength(1);
    expect(labelsOf(person("staff", []))).not.toContain("Login activity");
  });

  it("shows them to a teacher too, with Class tests once: their own page, which lists every class's then", () => {
    const menu = menuOf(given("teacher"));
    expect(menu.map((i) => i.label)).toEqual(expect.arrayContaining(["Login activity", "Feedback Inbox", "Requests"]));
    expect(menu.filter((i) => i.label === "Class tests").map((i) => i.href)).toEqual(["/school/class-tests"]);
    // With the teacher's own list too, their own Class tests page is the one.
    const own: AuthUser = { ...given("teacher"), permissions: [...GIVEN, "classwork.view"] };
    expect(menuOf(own).filter((i) => i.label === "Class tests").map((i) => i.href)).toEqual(["/class-tests"]);
  });
});

describe("the small label above the page's name in the top bar", () => {
  const item = (href: string) => NAV_ITEMS.find((i) => i.href === href);

  it("is the same heading the page stands under in the menu", () => {
    for (const [href, heading] of [
      ["/school/students", "People"],
      ["/teachers", "People"],
      ["/staff", "People"],
      ["/school-class", "Academics"],
      ["/school/timetable", "Academics"],
      ["/school/exams", "Academics"],
      ["/school/results", "Academics"],
      ["/attendance/students", "Attendance & leave"],
      ["/leaves", "Attendance & leave"],
      ["/fees/structure", "Finance & transport"],
      ["/transport/routes", "Finance & transport"],
      ["/letters", "Office"],
      ["/permissions", "School setup"],
      ["/my-leave", "My work"],
    ]) {
      expect(kickerOf(item(href), "KKR Public School"), href).toBe(heading);
    }
  });

  it("is the school's name for the pages of Main and Account", () => {
    for (const href of ["/dashboard", "/calendar", "/settings"]) expect(kickerOf(item(href), "KKR Public School"), href).toBe("KKR Public School");
  });

  it("is the school's name for a page it has no kind for", () => {
    expect(kickerOf(undefined, "KKR Public School")).toBe("KKR Public School");
  });
});

describe("the menu of the people who run a school", () => {
  const forAdmin = menuOf(person("school_admin"));

  it("has Classes, ONE Students row and ONE Teachers row (their active / inactive lists are tabs on their pages)", () => {
    expect(forAdmin.map((i) => [i.label, i.href])).toEqual([
      ["Dashboard", "/dashboard"],
      ["Calendar", "/calendar"],
      ["Students", "/school/students"],
      ["Teachers", "/teachers"],
      ["Staff", "/staff"],
      ["Login activity", "/login-activity"],
      ["Inquiries", "/inquiries"],
      ["Feedback Inbox", "/feedback-inbox"],
      ["Requests", "/requests"],
      ["Classes", "/school-class"],
      ["School timings", "/school/timings"],
      ["Class timetables", "/school/timetable"],
      ["Teacher timetable", "/school/teacher-timetable"],
      ["Exam timetable", "/school/exam-timetable"],
      ["Teacher Daily Report", "/teacher-activity"],
      ["Exam", "/school/exams"],
      ["Class tests", "/school/class-tests"],
      ["Result", "/school/results"],
      ["Student", "/attendance/students"],
      ["Teacher", "/attendance/teachers"],
      ["Staff", "/attendance/staff"],
      ["QR code", "/attendance/qr"],
      ["Paid leave", "/attendance/paid-leave"],
      ["Leave & arrangements", "/school/arrangements"],
      ["Student pickup", "/student-pickup"],
      ["Student leave", "/leaves"],
      ["Fee structure", "/fees/structure"],
      ["Student fees", "/fees/students"],
      ["Special fees", "/fees/confirm"],
      ["Events & functions", "/events"],
      ["Vehicles", "/transport/vehicles"],
      ["Drivers", "/transport/drivers"],
      ["Routes", "/transport/routes"],
      ["Live tracking", "/transport/tracking"],
      ["Expenses", "/accounts/expenses"],
      ["Payroll", "/accounts/payroll"],
      ["Money overview", "/accounts/overview"],
      ["Day book", "/accounts/day-book"],
      ["Letters", "/letters"],
      ["Documents", "/documents"],
      ["Academic years", "/school/academic-years"],
      ["Promotion", "/school/promotion"],
      ["Permissions", "/permissions"],
      ["Subscription", "/subscription"],
      ["Settings", "/settings"],
    ]);
    expect(NAV_ITEMS.some((i) => i.label === "School Class")).toBe(false);
  });

  it("gives teachers the Calendar and the leave requests, parents the Calendar (2026-11-04), and nothing of the school's setup, until the school says otherwise", () => {
    expect(labelsOf(person("teacher"))).toEqual(["Dashboard", "My class", "Time table", "CW & Homework", "Exams", "Result", "Class tests", "Syllabus & Target", "Calendar", "Student leave", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("parent"))).toEqual(["Dashboard", "Calendar", "Settings"]);
  });

  it("gives every teacher the Exams page (2026-12-03), and nobody else, whatever their boxes say", () => {
    expect(NAV_ITEMS.find((i) => i.label === "Exams")).toMatchObject({ href: "/my-exams", group: "Main", permission: ["exams.view"] });
    expect(labelsOf(person("teacher", ["exams.view"]))).toContain("Exams");
    expect(labelsOf(person("teacher", ["calendar.view"]))).not.toContain("Exams");
    for (const role of ["school_admin", "principal", "receptionist", "parent"] as const) expect(labelsOf(person(role, ["exams.view"]))).not.toContain("Exams");
  });

  it("has Result as its own row under the exams' row (2026-12-04): the school's under Exam, a teacher's under Exams", () => {
    expect(NAV_ITEMS.find((i) => i.href === "/school/results")).toMatchObject({ label: "Result", group: "Academics", permission: ["exams.manage"], schoolWide: true });
    expect(NAV_ITEMS.find((i) => i.href === "/my-results")).toMatchObject({ label: "Result", group: "Main", permission: ["exams.view"], teachersOnly: true });
    expect(menuOf(person("teacher", ["exams.view"])).filter((i) => i.label === "Result").map((i) => i.href)).toEqual(["/my-results"]);
    expect(menuOf(person("school_admin")).filter((i) => i.label === "Result").map((i) => i.href)).toEqual(["/school/results"]);
    expect(activeNavItem("/school/results")?.label).toBe("Result");
    expect(activeNavItem("/my-results")?.href).toBe("/my-results");
  });

  it("a driver (staff post Driver) keeps the Dashboard, the Calendar and Settings only: no leave, letters, documents or salary (2026-12-15)", () => {
    const driver: AuthUser = { ...person("staff"), roleLabel: "Driver" };
    expect(labelsOf(driver)).toEqual(["Dashboard", "Calendar", "Settings"]);
    expect(labelsOf({ ...person("staff"), roleLabel: "Librarian" })).toContain("My salary"); // another staff post keeps its pages
  });

  it("gives the staff who work for the school without teaching (2026-11-07) the Dashboard and the Calendar, and nothing of the school's setup; Staff and Permissions are for the people who run the school", () => {
    // The director (management) also looks at the fees (2026-12-07, owner: "sirf dekhna"; the server's default).
    expect(labelsOf(person("management"))).toEqual(["Dashboard", "Calendar", "Fee structure", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    for (const role of ["staff"] as const) {
      expect(labelsOf(person(role))).toEqual(["Dashboard", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    }
    expect(NAV_ITEMS.find((i) => i.href === "/staff")?.roles).toEqual(["school_admin", "principal"]);
    expect(NAV_ITEMS.find((i) => i.href === "/permissions")?.roles).toEqual(["school_admin"]);
    expect(labelsOf(person("principal"))).not.toContain("Permissions");
  });

  it("the menu follows what the school allowed (Permissions, 2026-11-10): a receptionist with these boxes ticked sees exactly these pages", () => {
    const reception = person("receptionist", ["calendar.view", "students.view", "students.add", "attendance.view", "attendance.mark", "leaves.view"]);
    expect(menuOf(reception).map((i) => [i.submenu ?? "", i.label, i.href])).toEqual([
      ["", "Dashboard", "/dashboard"],
      ["", "Calendar", "/calendar"],
      ["", "Students", "/school/students"],
      ["Attendance", "Student", "/attendance/students"],
      ["", "Student leave", "/leaves"],
      ["", "My leave", "/my-leave"],
      ["", "My letters", "/my-letters"],
      ["", "My documents", "/my-documents"],
      ["", "My salary", "/my-salary"],
      ["", "Settings", "/settings"],
    ]);
    // Teachers' attendance is its own permission; the platform's pages and the school's set-up are never given by a box.
    expect(labelsOf(person("receptionist", ["attendance.teachers"]))).toEqual(["Dashboard", "Teacher", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["students.view", "attendance.view"]))).not.toContain("Manage Students");
    expect(labelsOf(person("receptionist", ["students.view", "attendance.view"]))).not.toContain("Inactive students");
    // The inactive students are a tab of the Students page (the tab asks for students.status), not a menu entry.
    expect(labelsOf(person("receptionist", ["students.view", "students.status"]))).toContain("Students");
    expect(labelsOf(person("receptionist", ["students.view", "students.status"]))).not.toContain("Inactive students");
    expect(labelsOf(person("receptionist", ["students.view"]))).not.toContain("Permissions");
    // Settings are available to everyone; without permissions the dashboard is the only work area.
    expect(labelsOf(person("receptionist", []))).toEqual(["Dashboard", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("school_admin", []))).toContain("Permissions");
    // The platform team sees the platform's pages only, whatever list a session carries.
    expect(labelsOf(person("super_admin", ["students.view"]))).toEqual(["Dashboard", "Schools", "Plan", "Role changes", "School health", "Settings"]);
  });

  it("the school's pages follow their own keys, and never show admin-only pages to delegated staff", () => {
    const keys = ["teachers.view", "staff.view", "classes.view", "classes.manage", "years.manage", "promotion.manage", "timetable.edit", "exams.manage"];
    expect(labelsOf(person("receptionist", keys))).toEqual([
      "Dashboard",
      "Teachers",
      "Staff",
      "Classes",
      "School timings",
      "Class timetables",
      "Teacher timetable",
      "Exam timetable",
      "Exam",
      "Result",
      "Leave & arrangements",
      "Academic years",
      "Promotion",
      "My leave",
      "My letters",
      "My documents",
      "My salary",
      "Settings",
    ]);
    // One key, one Teachers row (active / inactive are its tabs); view and setup share the single Classes entry.
    expect(labelsOf(person("receptionist", ["teachers.view"]))).toEqual(["Dashboard", "Teachers", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["classes.view"]))).toEqual(["Dashboard", "Classes", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["timetable.edit"]))).toEqual(["Dashboard", "School timings", "Class timetables", "Teacher timetable", "Exam timetable", "Leave & arrangements", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    // Permissions is admin-only; the separate Manage Teacher entry has joined Teacher.
    for (const label of ["Manage Students", "Manage Teacher", "Permissions"]) expect(labelsOf(person("receptionist", [...keys, "students.view"]))).not.toContain(label);
    // A teacher (own classes) and a parent are not given the school's pages by these keys.
    expect(labelsOf(person("teacher", [...keys, "calendar.view"]))).toEqual(["Dashboard", "My class", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("parent", keys))).toEqual(["Dashboard", "Settings"]);
  });

  it("Teacher Daily Report is the school's (and allowed staff's); a teacher has CW & Homework instead; Teaching progress is gone (2026-12-03)", () => {
    expect(labelsOf(person("receptionist", ["progress.view"]))).toEqual(["Dashboard", "Teacher Daily Report", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    // The day by teacher is the school's look (not a teacher's); their own day of class work is its own page (2026-12-03).
    expect(labelsOf(person("teacher", ["classwork.view"]))).toContain("CW & Homework");
    expect(labelsOf(person("teacher", ["classwork.view"]))).not.toContain("Teacher Daily Report");
    expect(labelsOf(person("school_admin"))).not.toContain("CW & Homework");
    expect(labelsOf(person("receptionist", ["calendar.view"]))).not.toContain("Teacher Daily Report");
    expect(labelsOf(person("parent"))).not.toContain("Teacher Daily Report");
    expect(NAV_ITEMS.map((i) => i.label)).not.toContain("Teaching progress");
  });

  it("Transport is one row that opens Vehicles, Drivers, Routes and Live tracking (2026-11-10; Live tracking back 2026-12-14), for the people allowed transport.view; not for teachers or parents", () => {
    const pages = NAV_ITEMS.filter((i) => i.submenu === "Transport");
    expect(pages.map((i) => [i.label, i.href])).toEqual([
      ["Vehicles", "/transport/vehicles"],
      ["Drivers", "/transport/drivers"],
      ["Routes", "/transport/routes"],
      ["Live tracking", "/transport/tracking"],
    ]);
    expect(SUBMENUS.Transport).toBeDefined();
    expect(NAV_ITEMS.some((i) => i.label === "Transport")).toBe(false);
    expect(labelsOf(person("receptionist", ["transport.view"]))).toEqual(["Dashboard", "Vehicles", "Drivers", "Routes", "Live tracking", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["calendar.view"]))).not.toContain("Vehicles");
    expect(labelsOf(person("teacher", ["transport.view", "calendar.view"]))).toEqual(["Dashboard", "My class", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("parent", ["transport.view"]))).toEqual(["Dashboard", "Settings"]);
    expect(activeNavItem("/transport/routes", menuOf(person("school_admin")))?.label).toBe("Routes");
  });

  it("Fees is one row that opens Fee structure (fees.view), Student fees (fees.collect or fees.manage) and Special fees (the school admin and whom the admin chose); not for teachers or parents", () => {
    const pages = NAV_ITEMS.filter((i) => i.submenu === "Fees");
    expect(pages.map((i) => [i.label, i.href])).toEqual([
      ["Fee structure", "/fees/structure"],
      ["Student fees", "/fees/students"],
      ["Special fees", "/fees/confirm"],
    ]);
    expect(SUBMENUS.Fees).toBeDefined();
    expect(NAV_ITEMS.some((i) => i.label === "Fees")).toBe(false);
    expect(labelsOf(person("accountant", ["fees.view"]))).toEqual(["Dashboard", "Fee structure", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["calendar.view"]))).not.toContain("Fee structure");
    expect(labelsOf(person("teacher", ["fees.view", "calendar.view"]))).toEqual(["Dashboard", "My class", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("parent", ["fees.view"]))).toEqual(["Dashboard", "Settings"]);
    expect(activeNavItem("/fees/structure", menuOf(person("school_admin")))?.label).toBe("Fee structure");
    expect(labelsOf(person("receptionist", ["fees.view", "fees.collect"]))).toEqual(["Dashboard", "Fee structure", "Student fees", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("accountant", ["fees.view", "fees.manage"]))).toContain("Student fees");
    // 2026-12-07: the Submit fees row was tried and taken away again (owner: fees are taken on Student fees itself).
    expect(NAV_ITEMS.some((i) => i.href === "/fees/submit")).toBe(false);
    expect(activeNavItem("/fees/students/upload", menuOf(person("school_admin")))?.label).toBe("Student fees");
    expect(activeNavItem("/fees/students/abc", menuOf(person("school_admin")))?.label).toBe("Student fees");
  });

  it("Documents (2026-11-19) is under Office, for the people allowed documents.view; not for teachers or parents", () => {
    expect(forAdmin.find((i) => i.label === "Documents")).toMatchObject({ href: "/documents", group: "Office" });
    expect(labelsOf(person("receptionist", ["documents.view"]))).toEqual(["Dashboard", "Documents", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["calendar.view"]))).not.toContain("Documents");
    expect(labelsOf(person("teacher", ["documents.view", "calendar.view"]))).not.toContain("Documents");
    expect(labelsOf(person("parent", ["documents.view"]))).toEqual(["Dashboard", "Settings"]);
    expect(activeNavItem("/documents", forAdmin)?.label).toBe("Documents");
  });

  it("Attendance > Staff and Leave & arrangements can be given to a kind of staff (2026-11-26); never to a teacher", () => {
    expect(labelsOf(person("receptionist", ["attendance.staff"]))).toEqual(["Dashboard", "Staff", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("receptionist", ["staffleaves.view"]))).toEqual(["Dashboard", "Leave & arrangements", "My leave", "My letters", "My documents", "My salary", "Settings"]);
    expect(labelsOf(person("teacher", ["attendance.staff", "staffleaves.view", "calendar.view"]))).toEqual(["Dashboard", "My class", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
  });

  it("a staff member who also teaches (a Coordinator who takes a class, 2026-11-26) sees the school's pages their role's list gives, beside their teacher's pages", () => {
    const teaching = (permissions: string[], schoolPermissions: string[]): AuthUser => ({ ...person("teacher", permissions), schoolPermissions });
    expect(labelsOf(teaching(["students.view", "attendance.view", "calendar.view", "fees.view"], ["students.view", "fees.view"]))).toEqual([
      "Dashboard",
      "My class",
      "Calendar",
      "Students",
      "Fee structure",
      "My leave",
      "My letters",
      "My documents",
      "My salary",
      "Settings",
    ]);
    // Their Class teacher list's attendance.view is their own class's: the whole school's Student attendance only when their role's list has it.
    expect(labelsOf(teaching(["attendance.view"], []))).not.toContain("Student");
    expect(labelsOf(teaching(["attendance.view"], ["attendance.view"]))).toContain("Student");
  });

  it("a parent's Calendar and a teacher's pages go when the school takes the boxes away", () => {
    expect(labelsOf(person("parent", []))).toEqual(["Dashboard", "Settings"]);
    expect(labelsOf(person("teacher", ["calendar.view"]))).toEqual(["Dashboard", "My class", "Calendar", "My leave", "My letters", "My documents", "My salary", "Settings"]);
  });

  it("My leave (2026-11-24) is for the people who work for the school and can ask for leave from their own login: not parents or the school admin, who answer it on Leave & arrangements", () => {
    for (const role of ["teacher", "principal", "accountant", "receptionist", "management", "staff"] as const) expect(labelsOf(person(role))).toContain("My leave");
    for (const role of ["school_admin", "parent", "student", "super_admin"] as const) expect(labelsOf(person(role))).not.toContain("My leave");
    expect(NAV_ITEMS.find((i) => i.label === "My leave")).toMatchObject({ href: "/my-leave", group: "My work" });
    expect(NAV_ITEMS.find((i) => i.label === "Leave & arrangements")?.submenu).toBeUndefined();
    expect(activeNavItem("/my-leave", menuOf(person("teacher")))?.label).toBe("My leave");
  });

  it("keeps students and teachers each on one sidebar row (their active / inactive lists are tabs, not menu entries)", () => {
    expect(labelsOf(person("school_admin"))).not.toContain("Manage Teacher");
    expect(labelsOf(person("school_admin"))).not.toContain("Manage Students");
    expect(forAdmin.filter((i) => i.submenu === "Students")).toEqual([]);
    expect(NAV_ITEMS.filter((i) => i.label === "Students").map((i) => [i.href, i.submenu])).toEqual([["/school/students", undefined]]);
    expect(NAV_ITEMS.some((i) => i.label === "Inactive students" || i.label === "Active students")).toBe(false);
    expect(SUBMENUS.Students).toBeUndefined();
    expect(forAdmin.filter((i) => i.submenu === "Teachers")).toEqual([]);
    expect(NAV_ITEMS.filter((i) => i.label === "Teachers").map((i) => [i.href, i.submenu])).toEqual([["/teachers", undefined]]);
    expect(NAV_ITEMS.some((i) => i.label === "Inactive teachers" || i.label === "Active teachers")).toBe(false);
    expect(SUBMENUS.Teachers).toBeUndefined();
    // Attendance's own "Teacher" row (2026-11-10) is teacher attendance, not the list of teachers.
    expect(NAV_ITEMS.some((i) => i.submenu !== "Attendance" && (i.label === "Teacher" || i.label === "Manage Teacher"))).toBe(false);
    // No two entries at one level share a name; under Attendance the row itself says which Teacher and Staff these are.
    const labels = forAdmin.map((i) => `${i.submenu ?? ""}/${i.label}`);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("has Exam as its own row under Academics (2026-11-29; before that at the top of the menu), lit up on an exam's own page too", () => {
    expect(NAV_ITEMS.some((i) => i.label === "Test & Exam")).toBe(false);
    const item = NAV_ITEMS.find((i) => i.label === "Exam");
    expect(item).toMatchObject({ href: "/school/exams", group: "Academics", permission: ["exams.manage"], schoolWide: true });
    expect(item?.submenu).toBeUndefined();
    expect(item?.roles).toEqual(["school_admin", "principal"]);
    expect(activeNavItem("/school/exams")?.label).toBe("Exam");
    expect(activeNavItem("/school/exams/e1")?.label).toBe("Exam");
  });

  it("has Attendance first under Attendance & leave, as one row that opens Student, Teacher and Staff (2026-11-10), for the people who run the school only; teachers mark themselves on their home", () => {
    const pages = NAV_ITEMS.filter((i) => i.submenu === "Attendance");
    expect(pages.map((i) => [i.label, i.href, i.title])).toEqual([
      ["Student", "/attendance/students", "Student attendance"],
      ["Teacher", "/attendance/teachers", "Teacher attendance"],
      ["Staff", "/attendance/staff", "Staff attendance"],
      // The school's QR, to print (2026-12-05).
      ["QR code", "/attendance/qr", "QR attendance"],
      // The days of leave a year the school pays (2026-12-23).
      ["Paid leave", "/attendance/paid-leave", "Paid leave"],
    ]);
    for (const page of pages) {
      expect(page.group).toBe("Attendance & leave");
      expect(page.roles).toEqual(["school_admin", "principal"]);
    }
    expect(SUBMENUS.Attendance).toBeDefined();
    // The only flat row of that name is a class's own teacher's (2026-12-03), never the school's.
    expect(NAV_ITEMS.filter((i) => i.label === "Attendance").map((i) => [i.href, i.roles, i.ofClass])).toEqual([["/class-attendance", ["teacher"], true]]);
    // Time table is every teacher's who may see timetables (their own periods are there), class teacher or not.
    expect(NAV_ITEMS.filter((i) => i.label === "Time table").map((i) => [i.href, i.ofClass])).toEqual([["/class-timetable", undefined]]);
    expect(NAV_ITEMS.find((i) => i.group === "Attendance & leave")?.href).toBe("/attendance/students");
    expect(activeNavItem("/attendance/teachers")?.href).toBe("/attendance/teachers");
    expect(activeNavItem("/teachers")?.href).toBe("/teachers");
    expect(activeNavItem("/staff")?.href).toBe("/staff");
  });

  it("the top bar says which attendance it is: a page's own title when it has one, else its menu label", () => {
    expect(pageTitleOf(activeNavItem("/attendance/teachers"))).toBe("Teacher attendance");
    expect(pageTitleOf(activeNavItem("/teachers"))).toBe("Teachers");
    expect(pageTitleOf(undefined)).toBe("Dashboard");
  });

  it("lights up the one Teachers row on its list (either tab), a teacher's own pages and the old management addresses", () => {
    expect(activeNavItem("/teachers")?.label).toBe("Teachers");
    expect(activeNavItem("/teachers/t1/edit")?.label).toBe("Teachers");
    expect(activeNavItem("/teachers/inactive")?.label).toBe("Teachers");
    expect(activeNavItem(pathForMenu({ pathname: "/teachers", search: "?status=inactive", state: null }))?.label).toBe("Teachers");
    expect(activeNavItem("/school/teachers/t1")?.label).toBe("Teachers");
    expect(activeNavItem("/school/teachers/new")?.label).toBe("Teachers");
  });

  it("has School timings and Class timetables nested under one Timetable row right after Classes in Academics", () => {
    const academics = NAV_ITEMS.filter((i) => i.roles.includes("school_admin") && i.group === "Academics");
    expect(academics.filter((i) => /timing|timetable/i.test(i.label)).map((i) => [i.label, i.href])).toEqual([
      ["School timings", "/school/timings"],
      ["Class timetables", "/school/timetable"],
      ["Teacher timetable", "/school/teacher-timetable"],
      ["Exam timetable", "/school/exam-timetable"],
    ]);
    // Timetable is a row that opens them (a submenu), not a page of its own.
    expect(academics.filter((i) => /timing|timetable/i.test(i.label)).map((i) => i.submenu)).toEqual(["Timetable", "Timetable", "Timetable", "Timetable"]);
    expect(academics.findIndex((i) => i.submenu === "Timetable")).toBe(academics.findIndex((i) => i.href === "/school-class") + 1);
    expect(SUBMENUS.Timetable).toBeDefined();
    expect(NAV_ITEMS.some((i) => i.label === "Timetable")).toBe(false);
    expect(activeNavItem("/school/timings")?.label).toBe("School timings");
    expect(activeNavItem("/school/timetable")?.label).toBe("Class timetables");
    expect(activeNavItem("/school/timetable/subjects")?.label).toBe("Class timetables");
    expect(activeNavItem("/school/timetable/teacher/t1")?.label).toBe("Class timetables");
    expect(activeNavItem("/school/classes")?.label).toBe("Classes");
    expect(activeNavItem("/school/classes/departments/d1")?.label).toBe("Classes");
  });

  it("lights up the matching child of Students on the active, inactive and class-filtered lists", () => {
    expect(activeNavItem("/school-class")?.label).toBe("Classes");
    expect(activeNavItem("/school-class/c5")?.label).toBe("Classes");
    expect(activeNavItem("/school-class/c5/timetable")?.label).toBe("Classes");
    expect(activeNavItem("/school-class/students", forAdmin)?.label).toBe("Students");
    expect(activeNavItem("/school/students", forAdmin)?.label).toBe("Students");
    expect(activeNavItem("/school/students/new", forAdmin)?.label).toBe("Students");
    expect(activeNavItem("/school/students/inactive", forAdmin)?.label).toBe("Students");
    // A person the school allowed to see students sees the same row.
    expect(activeNavItem("/school/students/new", menuOf(person("receptionist", ["students.view"])))?.label).toBe("Students");
  });
});

describe("a page opened from another menu entry keeps that entry lit", () => {
  it("keeps the Students row lit when Add student came from its class-filtered list", () => {
    const where = { pathname: "/school/students/new", state: cameFrom("/school-class/students", "Students") };
    expect(pathForMenu(where)).toBe("/school-class/students");
    expect(activeNavItem(pathForMenu(where))?.label).toBe("Students");
  });

  it("works for a class's own page too, which is lit under Classes", () => {
    const where = { pathname: "/school/students/new", state: cameFrom("/school-class/c5", "Class 5") };
    expect(activeNavItem(pathForMenu(where))?.label).toBe("Classes");
  });

  it("is the page's own address when nobody said where they came from", () => {
    expect(pathForMenu({ pathname: "/school/students/new", state: null })).toBe("/school/students/new");
    expect(activeNavItem(pathForMenu({ pathname: "/school/students/new", state: null }), menuOf(person("school_admin")))?.label).toBe("Students");
  });

  it("ignores anything in the state that is not an address of the app", () => {
    for (const state of [{ cameFrom: "x" }, { cameFrom: { href: 5 } }, { cameFrom: { href: "https://evil.example/" } }, { cameFrom: { href: "//evil.example" } }, "text", 7]) {
      expect(pathForMenu({ pathname: "/school/students/new", state })).toBe("/school/students/new");
    }
  });
});

describe("Subscription (2026-12-14)", () => {
  const sees = (role: UserRole, permissions?: string[]) => menuOf({ role, permissions } as AuthUser).some((i) => i.href === "/subscription");

  it("is the school admin's, and whoever of the people who run the school was given it", () => {
    expect(sees("school_admin")).toBe(true);
    expect(sees("principal")).toBe(false);
    expect(sees("principal", ["subscription.manage"])).toBe(true);
    expect(sees("staff", ["calendar.view", "subscription.manage"])).toBe(true);
    expect(sees("staff", ["calendar.view"])).toBe(false);
  });
});

describe("My bus (2026-12-15)", () => {
  const withBus = (user: AuthUser) => NAV_ITEMS.filter((i) => navVisible(i, user, { hasBus: true })).map((i) => i.label);

  it("is in the menu of a teacher or a staff member only while the school has given them a bus", () => {
    for (const role of ["teacher", "receptionist", "accountant", "staff"] as const) {
      expect(labelsOf(person(role))).not.toContain("My bus");
      expect(withBus(person(role))).toContain("My bus");
    }
  });

  it("is never in the menu of the people who run the school, a parent or the platform team, with a bus or without", () => {
    for (const role of ["school_admin", "super_admin", "parent"] as const) {
      expect(labelsOf(person(role))).not.toContain("My bus");
      expect(withBus(person(role))).not.toContain("My bus");
    }
  });
});
