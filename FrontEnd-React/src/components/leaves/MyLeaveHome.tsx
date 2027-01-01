import { CalendarMinus } from "lucide-react";
import { Link } from "react-router";
import { useFeatureOff } from "../../features/featureFlags";
import { useAuth } from "../../hooks/useAuth";
import { useGetMyLeavesQuery } from "../../redux/api/attendanceApi";
import { dayRange } from "../../utils/calendar";
import { LEAVE_LOOK, answerLine, leaveDays, leavesOnHome } from "../../utils/leaves";
import { todayInIndia } from "../../utils/students";
import { DashCard } from "../dashboard/school/DashCard";
import { NAV_ITEMS, navVisible } from "../layout/nav-config";
import { Badge } from "../ui/Badge";
import { LeaveStatusBadge } from "./LeaveBits";

/** Whoever has My leave in their menu has it on their home. */
const MY_LEAVE = NAV_ITEMS.find((item) => item.href === "/my-leave")!;
const SHOWN = 3;

function useMyLeaveOnHome() {
  const { user } = useAuth();
  const off = useFeatureOff("leave");
  const items = useGetMyLeavesQuery(undefined, { skip: off || !user || !navVisible(MY_LEAVE, user) }).data?.data.items;
  return leavesOnHome(items ?? [], todayInIndia());
}

/**
 * "Leave 31 Dec: Pending" beside the greeting of a teacher's or a staff member's home (2026-12-30, the owner: "header per bhi dikhao leave ka
 * status"): the leave something last happened to. Nothing while there is none to say.
 */
export function MyLeaveChip() {
  const latest = useMyLeaveOnHome()[0];
  if (!latest) return null;
  const { label, tone } = LEAVE_LOOK[latest.status];
  return (
    <Link to="/my-leave" className="rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
      <Badge tone={tone} className="h-[26px] px-3">
        {`Leave ${dayRange(latest.fromDate, latest.toDate)}: ${label}`}
      </Badge>
    </Link>
  );
}

/** The same on the page: the days, the reason and the school's answer with its reason. */
export function MyLeaveCard() {
  const leaves = useMyLeaveOnHome().slice(0, SHOWN);
  if (leaves.length === 0) return null;
  return (
    <DashCard
      title="My leave"
      icon={<CalendarMinus className="size-4" />}
      aside={
        <Link to="/my-leave" className="text-primary hover:text-primary-deep">
          See all →
        </Link>
      }
    >
      <ul className="divide-y divide-border">
        {leaves.map((l) => (
          <li key={l.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-foreground">{leaveDays(l)}</p>
              <LeaveStatusBadge status={l.status} />
            </div>
            <p className="break-words text-foreground-secondary">{l.reason}</p>
            {answerLine(l) && <p className="break-words text-xs font-semibold text-foreground-muted">{answerLine(l)}</p>}
          </li>
        ))}
      </ul>
    </DashCard>
  );
}
