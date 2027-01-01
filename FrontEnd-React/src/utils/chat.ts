import type { UserRole } from "../types";

/** Who has Chat on the website (the server's CHAT_STAFF_ROLES): the people of a school who sign in here. Parents chat in their app. */
export const CHAT_ROLES: readonly UserRole[] = ["school_admin", "principal", "accountant", "teacher", "receptionist", "management", "staff"];

export const CHAT_TEXT_MAX = 2000;

/** Why somebody reports a message or a person (the server's REPORT_REASONS). */
export const REPORT_REASONS = [
  { value: "abuse", label: "Rude or abusive" },
  { value: "threat", label: "Threat or bullying" },
  { value: "sexual", label: "Sexual or indecent" },
  { value: "child", label: "Puts a child at risk" },
  { value: "spam", label: "Spam or fraud" },
  { value: "other", label: "Something else" },
] as const;
export const REPORT_NOTE_MAX = 500;

/**
 * The lists of the Chat page: whom one is looking for. `roles` null: everyone. Students is there for the ones who may write to parents (the
 * server says who): the children, each opening the conversation with their parent.
 */
export const CHAT_GROUPS = [
  { key: "all", label: "All", roles: null, none: "Nobody else has a login yet" },
  { key: "students", label: "Students", roles: ["parent"], none: "No students here yet" },
  { key: "teachers", label: "Teachers", roles: ["teacher"], none: "No teacher has a login yet" },
  { key: "staff", label: "Staff", roles: ["accountant", "receptionist", "management", "staff"], none: "No staff member has a login yet" },
  { key: "admin", label: "Admin", roles: ["school_admin", "principal"], none: "No admin or principal to write to" },
] as const;

export type ChatGroupKey = (typeof CHAT_GROUPS)[number]["key"];

export const inChatGroup = (role: string, key: ChatGroupKey) => {
  const roles = CHAT_GROUPS.find((g) => g.key === key)!.roles as readonly string[] | null;
  return !roles || roles.includes(role);
};

const inIndia = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });

/** "9:30 am" */
export const chatTime = (iso: string) => inIndia(iso, { hour: "numeric", minute: "2-digit", hour12: true });

/** The line between the days of a conversation: "Today", "Yesterday", "4 Dec 2026". */
export function chatDay(iso: string, now: number = Date.now()): string {
  const day = (at: string) => inIndia(at, { day: "numeric", month: "short", year: "numeric" });
  if (day(iso) === day(new Date(now).toISOString())) return "Today";
  if (day(iso) === day(new Date(now - 24 * 60 * 60 * 1000).toISOString())) return "Yesterday";
  return day(iso);
}
