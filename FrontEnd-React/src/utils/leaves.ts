import type { Leave, LeaveStatus, StaffLeave } from "../types";
import { dayRange } from "./calendar";
import { momentOf } from "./loginActivity";

export const LEAVE_LOOK: Record<LeaveStatus, { label: string; tone: "warning" | "success" | "danger" | "neutral" }> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  cancelled: { label: "Taken back", tone: "neutral" },
};

/** On the school's own list a request is New until its last day has passed, and Pending after it. */
export const requestLook = (l: Pick<Leave, "status" | "toDate">, today: string) => (l.status === "pending" && l.toDate >= today ? ({ label: "New", tone: "info" } as const) : LEAVE_LOOK[l.status]);

/** "12 Nov to 13 Nov · 2 days". */
export const leaveDays = (l: Pick<Leave, "fromDate" | "toDate" | "days">) => `${dayRange(l.fromDate, l.toDate)} · ${l.days} day${l.days === 1 ? "" : "s"}`;

/** "Approved by Meena Singh: Get well soon", "Declined by Asha Verma", "Taken back by Ravi Verma (Father) on 2 Jan 27, 3:45 PM". */
export function answerLine(l: Pick<Leave, "status" | "decidedBy" | "note" | "cancelledBy" | "cancelledAt">): string | null {
  if (l.status === "cancelled") return l.cancelledBy && l.cancelledAt ? `${LEAVE_LOOK.cancelled.label} by ${l.cancelledBy} on ${momentOf(l.cancelledAt)}` : null;
  if (!l.decidedBy || (l.status !== "approved" && l.status !== "declined")) return null;
  return `${LEAVE_LOOK[l.status].label} by ${l.decidedBy.name}${l.note ? `: ${l.note}` : ""}`;
}

/** A proper reason: a word of three letters at least, in any script (the server asks for the same). "x", "." and "123" say nothing. */
export const saysSomething = (reason: string) => /(?:[\p{L}\p{M}][^\p{L}\p{M}]*){3}/u.test(reason);

/** How long an answer stays on a person's home. */
const ANSWER_STAYS_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * My leave on a person's home and in its header: one waiting for its answer, an approved one until it is over, and any answer for three days.
 * The last thing that happened comes first.
 */
export function leavesOnHome(leaves: readonly StaffLeave[], today: string, now = Date.now()): StaffLeave[] {
  const last = (l: StaffLeave) => l.decidedAt ?? l.createdAt;
  const justAnswered = (l: StaffLeave) => l.decidedAt !== null && now - Date.parse(l.decidedAt) < ANSWER_STAYS_MS;
  return leaves
    .filter((l) => l.status === "pending" || (l.status === "approved" && l.toDate >= today) || (l.status !== "cancelled" && justAnswered(l)))
    .sort((a, b) => last(b).localeCompare(last(a)));
}
