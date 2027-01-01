import { Armchair, BadgePercent, Banknote, CalendarClock, CalendarMinus, ClipboardCheck, Clock4, GraduationCap, IndianRupee, Landmark, PhoneCall, UserRoundPlus, UserRoundX, type LucideIcon } from "lucide-react";
import { rupees } from "./fees";
import type { AttentionKind } from "../types";

/** The words and links of the school's dashboard, kept here so they can be tested one by one. */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type AttentionTone = "danger" | "warning" | "info";

interface Attention {
  text: string;
  /** Where it is dealt with; null when the person cannot open that page. */
  to: string | null;
  tone: AttentionTone;
}

/** This close to the new year, a promotion that is not approved is the loudest line. */
const LAST_DAYS = 7;

/**
 * One line of "Needs your attention". Only the people who run the school (`manages`) can open the attendance and class pages; the leaves
 * are open to the accountant too (the API decides what they may do there). The teachers' and staff's leave is counted by the API only for
 * whoever may see it, so its line always leads to its tab of the Leave page.
 */
export function attentionItem(kind: AttentionKind, count: number, manages: boolean, amount = 0): Attention {
  const one = count === 1;
  switch (kind) {
    case "fees_late":
      return { text: `${count} ${one ? "student has" : "students have"} late fees · ${rupees(amount)}`, to: "/fees/students?show=late", tone: "danger" };
    case "fees_confirm":
      return { text: `${count} ${one ? "student's" : "students'"} special fees need your OK`, to: "/fees/confirm", tone: "warning" };
    case "cheques_pending":
      return { text: `${count} ${one ? "cheque or demand draft is" : "cheques or demand drafts are"} waiting to clear · ${rupees(amount)}`, to: "/fees/students", tone: "warning" };
    case "followups_due":
      return { text: `${count} admission ${one ? "inquiry needs" : "inquiries need"} a follow-up call`, to: "/inquiries", tone: "info" };
    case "salary_pending":
      return { text: `${count} salary ${one ? "slip is" : "slips are"} not paid yet · ${rupees(amount)}`, to: "/accounts/payroll", tone: "warning" };
    case "teachers_absent":
      return { text: `${count} ${one ? "teacher is" : "teachers are"} absent today`, to: manages ? "/attendance/teachers" : null, tone: "danger" };
    case "teachers_not_marked":
      return { text: `${count} ${one ? "teacher has" : "teachers have"} not marked attendance today`, to: manages ? "/attendance/teachers" : null, tone: "warning" };
    case "attendance_pending":
      return { text: `${count} ${one ? "class has" : "classes have"} not taken today's attendance`, to: manages ? "/attendance/students" : null, tone: "warning" };
    case "staff_leave_pending":
      return { text: `${count} teacher or staff leave ${one ? "request is" : "requests are"} waiting for an answer`, to: "/leaves?tab=teachers", tone: "warning" };
    case "leave_pending":
      return { text: `${count} student leave ${one ? "request is" : "requests are"} waiting for an answer`, to: "/leaves", tone: "info" };
    case "no_class_teacher":
      return { text: `${count} ${one ? "class has" : "classes have"} no class teacher`, to: manages ? "/school-class" : null, tone: "warning" };
    case "full_sections":
      return { text: `${count} ${one ? "section is" : "sections are"} full`, to: manages ? "/school-class" : null, tone: "info" };
    case "promotion_approval":
      return { text: "The promotion list is waiting for your approval", to: "/school/promotion", tone: "warning" };
    case "promotion_due":
      return { text: `The next year starts ${one ? "tomorrow" : `in ${count} days`}, but no promotion list has been approved yet`, to: "/school/promotion", tone: count <= LAST_DAYS ? "danger" : "warning" };
    case "promotion_waiting":
      return { text: `${count} ${one ? "student hasn't" : "students haven't"} been promoted to the new year yet`, to: "/school/promotion", tone: "warning" };
  }
}

const parts = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, date };
};

/** "12 Nov", "20 to 27 Nov", "30 Nov to 2 Dec": a day or a run of days, short. */
export function shortRange(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  const first = `${a.date} ${MONTHS[a.month - 1].slice(0, 3)}`;
  if (start === end) return first;
  const last = `${b.date} ${MONTHS[b.month - 1].slice(0, 3)}`;
  return a.month === b.month && a.year === b.year ? `${a.date} to ${last}` : `${first} to ${last}`;
}

/** "2026-11" as "Nov" (for an axis) and "November 2026" (for a tooltip). */
export function monthName(month: string): { short: string; full: string } {
  const { year, month: m } = parts(`${month}-01`);
  return { short: MONTHS[m - 1].slice(0, 3), full: `${MONTHS[m - 1]} ${year}` };
}

/** A whole percent of the total; 0 when there is no total. */
export const shareOf = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));

/** One thing waiting for the head: the words, where it is dealt with (null when this person cannot open that page), how loud, its icon. */
export interface AttentionRow extends Attention {
  key: string;
  icon: LucideIcon;
}

const ICONS: Record<AttentionKind, LucideIcon> = {
  teachers_absent: UserRoundX,
  teachers_not_marked: Clock4,
  attendance_pending: ClipboardCheck,
  staff_leave_pending: CalendarMinus,
  leave_pending: CalendarClock,
  no_class_teacher: UserRoundPlus,
  full_sections: Armchair,
  fees_late: IndianRupee,
  cheques_pending: Landmark,
  followups_due: PhoneCall,
  salary_pending: Banknote,
  fees_confirm: BadgePercent,
  promotion_approval: GraduationCap,
  promotion_due: GraduationCap,
  promotion_waiting: GraduationCap,
};

/**
 * What waits for the head, in the order the server sent (most urgent first), and, first of all, what a new school has not done yet (no
 * student, no teacher). Every line is a sentence with its icon, so it never depends on colour alone.
 */
export function attentionRows(
  attention: { kind: AttentionKind; count: number; amount?: number }[],
  { students, teachers, opens }: { students: number; teachers: number; opens: (to: string) => boolean },
): AttentionRow[] {
  const linked = (to: string | null) => (to && opens(to) ? to : null);
  const starters: AttentionRow[] = [];
  if (students === 0) starters.push({ key: "first-student", text: "Add your first student", to: linked("/school/students/new"), tone: "info", icon: UserRoundPlus });
  if (teachers === 0) starters.push({ key: "first-teacher", text: "Add your teachers", to: linked("/teachers"), tone: "info", icon: UserRoundPlus });
  return [
    ...starters,
    ...attention.map((a) => {
      const item = attentionItem(a.kind, a.count, true, a.amount);
      return { key: a.kind, ...item, to: linked(item.to), icon: ICONS[a.kind] };
    }),
  ];
}
