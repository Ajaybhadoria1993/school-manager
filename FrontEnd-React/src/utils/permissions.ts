import type { AuthUser, UserRole } from "../types";

/** The people who run the school: they can do everything, so no permission is asked of them. */
export const FULL_ACCESS_ROLES: readonly UserRole[] = ["school_admin", "principal"];

/**
 * What a kind of login may do until the school chooses (the server's DEFAULT_PERMISSIONS): used only for a session that does not carry its own
 * list (a server that is older than this screen), so nobody loses a page they had.
 */
const USUAL: Partial<Record<UserRole, readonly string[]>> = {
  teacher: ["calendar.view", "attendance.view", "attendance.mark", "leaves.view", "leaves.decide", "classwork.view", "classwork.manage", "exams.view", "exams.marks", "timetable.view"],
  parent: ["calendar.view", "child.attendance", "child.timetable", "child.exams", "child.diary", "child.leave", "child.transport", "child.documents", "child.fees"],
  accountant: ["dashboard.view", "students.view", "calendar.view", "fees.view", "fees.collect", "fees.manage", "accounts.reports", "expenses.view", "expenses.manage", "payroll.view", "payroll.manage", "events.view", "events.collect", "events.manage"],
  // Her desk (the server's DEFAULT_PERMISSIONS.receptionist, 2026-12-06).
  receptionist: ["students.view", "students.add", "teachers.view", "teachers.add", "staff.view", "staff.add", "inquiries.view", "inquiries.manage", "attendance.view", "attendance.teachers", "attendance.staff", "attendance.markPeople", "transport.view", "fees.view", "fees.collect", "events.view", "events.collect", "documents.view", "letters.view", "letters.manage", "timetable.edit", "calendar.view", "history.view"],
  management: ["calendar.view", "fees.view"],
  staff: ["calendar.view"],
};

/**
 * Whether this person may do what any of the permissions say: always for the school admin and the principal; for anyone else when their
 * kind of person has one of them (the school ticked it on the Permissions page). The menu and the pages follow this; the server checks too.
 */
export function can(user: AuthUser | null | undefined, ...keys: string[]): boolean {
  if (!user) return false;
  if (FULL_ACCESS_ROLES.includes(user.role)) return true;
  const list = user.permissions ?? USUAL[user.role] ?? [];
  return keys.some((key) => list.includes(key));
}

/**
 * Approving the promotion list: the school admin by right, and anyone the school admin ticked "Approve or reject the promotion list" for (2026-12-22, the owner:
 * "school admin hi top"). The principal is not let in by full access. The server checks the same.
 */
export function mayApprovePromotion(user: AuthUser | null | undefined): boolean {
  if (!user) return false;
  if (user.role === "school_admin") return true;
  if (user.role === "principal") return false;
  return canOnSchool(user, "promotion.approve");
}

/** A login that works on its own classes or children, not on the school. */
const OWN_ONLY_ROLES: readonly UserRole[] = ["teacher", "parent", "student"];

/**
 * Whether this person may do it on the WHOLE school's pages (the menu's Students, Fees, every class's attendance): a teacher or a parent only
 * by what their staff role gives (a Coordinator who takes a class: 2026-11-26), never by their teacher's or parent's list; anyone else as `can`.
 */
export function canOnSchool(user: AuthUser | null | undefined, ...keys: string[]): boolean {
  if (!user) return false;
  if (!OWN_ONLY_ROLES.includes(user.role)) return can(user, ...keys);
  const list = user.schoolPermissions ?? [];
  return keys.some((key) => list.includes(key));
}

/**
 * A pickup handover is recorded only by the staff role the school assigned it to. School admins and
 * principals may audit its register, but the UI must never give them the student list or release action.
 * The server enforces the same rule in `requirePickupPermission`.
 */
export function canStudentPickup(user: AuthUser | null | undefined, ...keys: string[]): boolean {
  if (!user) return false;
  // The school admin and the principal record pickups too (2026-12-27), and give the permissions to whoever stands at the gate.
  if (FULL_ACCESS_ROLES.includes(user.role)) return true;
  const list = user.schoolPermissions ?? [];
  return keys.some((key) => list.includes(key));
}

/** A permission that needs another to make sense (a person who adds students must see them): the server adds it too. */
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
  "staff.settings": "staff.view",
  "classes.manage": "classes.view",
  "years.manage": "classes.view",
  "transport.manage": "transport.view",
  "fees.collect": "fees.view",
  "fees.manage": "fees.view",
  "documents.manage": "documents.view",
  "letters.manage": "letters.view",
  "staffleaves.decide": "staffleaves.view",
  "inquiries.manage": "inquiries.view",
  "promotion.approve": "promotion.manage",
  "payroll.undo": "payroll.manage",
  "staff.status": "staff.edit",
  "staff.teaching": "staff.edit",
  "fees.backdate": "fees.collect",
  "expenses.manage": "expenses.view",
  "payroll.manage": "payroll.view",
  "events.collect": "events.view",
  "events.manage": "events.view",
};

/** The list after one box is ticked or cleared: ticking brings what it needs, clearing takes away what needed it. */
export function toggled(list: readonly string[], key: string, on: boolean): string[] {
  const next = new Set(list);
  if (on) {
    next.add(key);
    // A key added here is visited too, so what it needs comes with it.
    for (const wanted of next) if (IMPLIES[wanted]) next.add(IMPLIES[wanted]);
  } else {
    next.delete(key);
    // And what stood on one of those cleared goes with it.
    for (let gone = true; gone; ) {
      gone = false;
      for (const [dependent, needed] of Object.entries(IMPLIES)) if (next.has(dependent) && !next.has(needed)) gone = next.delete(dependent);
    }
  }
  return [...next];
}

/** Two lists hold the same permissions, whatever the order. */
export const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** The school's subscription: its administrator, and whoever of the people who run the school was given it (full access alone is not it). */
/** A staff member whose post is Driver: their home is My trip, and the menu keeps only what a driver needs (2026-12-15). */
export const isDriver = (user: AuthUser | null | undefined): boolean => user?.role === "staff" && user.roleLabel === "Driver";

export const maySubscribe = (user: AuthUser | null | undefined): boolean => user?.role === "school_admin" || !!user?.permissions?.includes("subscription.manage");

/** The word on special fees that came into a new session: the school admin, and the people the admin chose by name (full access alone is not it). */
export const mayConfirmFees = (user: AuthUser | null | undefined): boolean => user?.role === "school_admin" || !!user?.permissions?.includes("fees.confirm");

/** Writing an inquiry: whoever has `inquiries.manage`, the school admin and the principal too (2026-12-26; till then they only read). */
export function canWriteInquiries(user: AuthUser | null | undefined): boolean {
  return can(user, "inquiries.manage");
}
