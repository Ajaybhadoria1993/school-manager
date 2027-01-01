/** A teacher's or staff member's own leave, as `/attendance/leaves/mine` sends it, and how a leave is said (the website's utils/leaves.ts). */
import type { Tone } from '@/core/theme/theme';
import { shortDay } from '@/core/utils/dates';

export type LeaveStatus = 'pending' | 'approved' | 'declined' | 'cancelled';

export interface StaffLeave {
  id: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  /** The school's reason with its answer. */
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  decidedAt: string | null;
  createdAt: string;
  /** Waiting, or approved and not begun: the person can take it back. */
  canCancel: boolean;
}

/** Another teacher (or staff member) on leave, or asking for it, on the days of one that waits. */
export interface OtherLeave {
  id: string;
  name: string;
  fromDate: string;
  toDate: string;
  status: 'approved' | 'pending';
}

export const STATUS_WORD: Record<LeaveStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  declined: 'Declined',
  cancelled: 'Taken back',
};

export const STATUS_TONE: Record<LeaveStatus, Tone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
  cancelled: 'grey',
};

type Days = Pick<StaffLeave, 'fromDate' | 'toDate' | 'days'>;

/** "10 Dec – 11 Dec", or "10 Dec". */
export const leaveSpan = (leave: Omit<Days, 'days'>) =>
  leave.fromDate === leave.toDate
    ? shortDay(leave.fromDate)
    : `${shortDay(leave.fromDate)} – ${shortDay(leave.toDate)}`;

/** "10 Dec – 11 Dec · 2 days", or "10 Dec · 1 day". */
export const leaveDays = (leave: Days) =>
  `${leaveSpan(leave)} · ${leave.days} ${leave.days === 1 ? 'day' : 'days'}`;

/** "Approved by Meena Singh: Get well soon", "Declined by Asha Verma"; null while nobody answered. */
export function answerLine(leave: {
  status: LeaveStatus;
  decidedBy: { name: string } | null;
  note: string | null;
}): string | null {
  if (
    !leave.decidedBy ||
    (leave.status !== 'approved' && leave.status !== 'declined')
  ) {
    return null;
  }
  return `${STATUS_WORD[leave.status]} by ${leave.decidedBy.name}${
    leave.note ? `: ${leave.note}` : ''
  }`;
}

/** A proper reason: a word of three letters at least, in any script (the server asks for the same). "x", "." and "123" say nothing. */
export const saysSomething = (reason: string) =>
  /(?:[\p{L}\p{M}][^\p{L}\p{M}]*){3}/u.test(reason);

/** How long an answer stays on a person's home. */
const ANSWER_STAYS_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * My leave on a person's home and in its header: one waiting for its answer, an approved one until it is over, and any answer for three days.
 * The last thing that happened comes first.
 */
export function leavesOnHome(
  leaves: readonly StaffLeave[],
  today: string,
  now = Date.now(),
): StaffLeave[] {
  const last = (l: StaffLeave) => l.decidedAt ?? l.createdAt;
  const justAnswered = (l: StaffLeave) =>
    l.decidedAt !== null && now - Date.parse(l.decidedAt) < ANSWER_STAYS_MS;
  return leaves
    .filter(
      l =>
        l.status === 'pending' ||
        (l.status === 'approved' && l.toDate >= today) ||
        (l.status !== 'cancelled' && justAnswered(l)),
    )
    .sort((a, b) => last(b).localeCompare(last(a)));
}
