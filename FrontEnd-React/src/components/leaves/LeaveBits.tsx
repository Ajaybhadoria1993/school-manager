import type { Leave, LeaveStatus } from "../../types";
import { LEAVE_LOOK, requestLook } from "../../utils/leaves";
import { Badge } from "../ui/Badge";

/** Pending (amber), Approved (green), Declined (red), Taken back (grey). */
export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  return <Badge tone={LEAVE_LOOK[status].tone}>{LEAVE_LOOK[status].label}</Badge>;
}

/** The same on the school's own list, where a request whose days are not over yet is New (blue). */
export function RequestBadge({ leave, today }: { leave: Pick<Leave, "status" | "toDate">; today: string }) {
  const look = requestLook(leave, today);
  return <Badge tone={look.tone}>{look.label}</Badge>;
}
