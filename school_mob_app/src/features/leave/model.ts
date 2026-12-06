/** A teacher's or staff member's own leave, as `/attendance/leaves/mine` sends it. */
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
  /** The school's note with its answer. */
  note: string | null;
  decidedBy: { name: string; role: string } | null;
  /** Waiting, or approved and not begun: the person can take it back. */
  canCancel: boolean;
}

export const STATUS_WORD: Record<LeaveStatus, string> = {
  pending: 'Waiting',
  approved: 'Approved',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export const STATUS_TONE: Record<LeaveStatus, Tone> = {
  pending: 'amber',
  approved: 'green',
  declined: 'red',
  cancelled: 'grey',
};

/** "10 Dec – 11 Dec · 2 days", or "10 Dec · 1 day". */
export function leaveDays(
  leave: Pick<StaffLeave, 'fromDate' | 'toDate' | 'days'>,
) {
  const span =
    leave.fromDate === leave.toDate
      ? shortDay(leave.fromDate)
      : `${shortDay(leave.fromDate)} – ${shortDay(leave.toDate)}`;
  return `${span} · ${leave.days} ${leave.days === 1 ? 'day' : 'days'}`;
}
